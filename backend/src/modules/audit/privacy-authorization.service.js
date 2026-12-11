import { config } from '../../config/env.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    lockAccount,
} from '../auth/auth.repository.js';

import {
    assertAccountAvailable,
} from '../auth/auth.policy.js';

import {
    lockReauthenticationSession,
    getReauthenticationLockState,
} from '../auth/reauthentication.repository.js';

import {
    findMfaMethod,
} from '../auth/mfa.repository.js';

import {
    lockAccessControl,
} from '../roles/roles.repository.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    authorizeAuditAdministrator,
    authorizeAuditCustomer,
    assertExactAuditPermission,
} from './audit-authorization.service.js';

import {
    assertAuditDatabaseId,
} from './audit.policy.js';

export const PRIVACY_SERVICE_ACCESS = Object.freeze({
    ADMINISTRATOR: 'admin',
    CUSTOMER: 'client',
});

export const PRIVACY_CUSTOMER_OPERATION = Object.freeze({
    READ: 'read',
    SUBMIT: 'submit',
    CANCEL: 'cancel',
});

export const PRIVACY_AUTHORIZATION_POLICY = Object.freeze({
    requireCurrentAccount: true,
    requireCurrentSession: true,
    requireFreshPermissions: true,
    requireVerifiedCustomerEmail: true,
    requireCustomerOwnership: true,
    requireAdministrativeReauthentication: true,
    allowPublicAccess: false,
    allowCustomerManagement: false,
    allowAutomaticErasure: false,
});

const customerContexts = new WeakMap();

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeSessionIdentity(auth, actor) {
    if (
        typeof auth.actorPublicId !== 'string' ||
        !UUID_PATTERN.test(auth.actorPublicId) ||
        typeof auth.sessionPublicId !== 'string' ||
        !UUID_PATTERN.test(auth.sessionPublicId) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType: actor.actorType,
        actorId: actor.actorId,
        actorPublicId: auth.actorPublicId,
        sessionId: actor.sessionId,
        sessionPublicId: auth.sessionPublicId,
        csrfTokenHash: auth.csrfTokenHash,
        mfaVerified: auth.mfaVerified === true,
        mfaRequired: auth.mfaRequired === true,
        emailVerified: auth.emailVerified === true,
        mustChangePassword:
            auth.mustChangePassword === true,
    });
}

async function validateCurrentIdentity(
    identity,
    connection,
) {
    const account = await lockAccount(
        identity.actorType,
        identity.actorId,
        connection,
    );

    assertAccountAvailable(account);

    if (
        account.public_id !== identity.actorPublicId ||
        Number(account.must_change_password) !== 0
    ) {
        throw new AuthorizationError();
    }

    const lockState =
        await getReauthenticationLockState(
            identity.actorType,
            identity.actorId,
            connection,
        );

    if (
        !lockState ||
        Number(lockState.locked ?? 0) === 1
    ) {
        throw new AuthenticationError();
    }

    const session =
        await lockReauthenticationSession(
            identity,
            connection,
        );

    if (
        !session ||
        session.public_id !== identity.sessionPublicId
    ) {
        throw new AuthenticationError();
    }

    const method = await findMfaMethod(
        identity.actorType,
        identity.actorId,
        connection,
        { lock: true },
    );

    const enabledMfa =
        method != null &&
        Number(method.is_enabled) === 1 &&
        method.verified_at != null &&
        method.disabled_at == null;

    const mfaRequired =
        Number(account.mfa_required) === 1 ||
        enabledMfa ||
        (
            identity.actorType === 'admin' &&
            config.auth.admin.mfaRequired
        );

    if (
        mfaRequired &&
        session.mfa_verified_at == null
    ) {
        throw new AuthorizationError();
    }

    if (
        identity.actorType === 'client' &&
        account.email_verified_at == null
    ) {
        throw new AuthorizationError();
    }

    return account;
}

/**
 * Administrator read authorization.
 *
 * Administrative mutations must instead use
 * withAuditManagementMutation, which requires
 * fresh password and TOTP verification.
 */
export async function authorizePrivacyAdministrator(
    auth,
    executor,
) {
    return authorizeAuditAdministrator(
        auth,
        'read',
        executor,
    );
}

/**
 * Execute an administrator read against a freshly
 * validated account, session and permission set.
 *
 * The callback is exclusively for trusted
 * internal read services.
 */
export async function withPrivacyAdministratorRead(
    auth,
    performRead,
) {
    if (typeof performRead !== 'function') {
        throw new TypeError(
            'Privacy read callback required.',
        );
    }

    const actor = await authorizePrivacyAdministrator(
        auth,
    );

    const identity = normalizeSessionIdentity(
        auth,
        actor,
    );

    return withTransaction(
        async (connection) => {
            await lockAccessControl(connection);

            await validateCurrentIdentity(
                identity,
                connection,
            );

            await authorizePrivacyAdministrator(
                identity,
                connection,
            );

            return performRead({
                auth: identity,
                connection,
            });
        },
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS
                    .READ_COMMITTED,
        },
    );
}

function assertCustomerOperation(operation) {
    if (
        !Object.values(
            PRIVACY_CUSTOMER_OPERATION,
        ).includes(operation)
    ) {
        throw new AuthorizationError();
    }

    return operation;
}

async function assertCustomerPermission(
    identity,
    operation,
    connection,
) {
    const permissions =
        await listEffectivePermissions(
            'client',
            identity.actorId,
            connection,
        );

    const action =
        operation === PRIVACY_CUSTOMER_OPERATION.READ
            ? 'read'
            : 'update';

    assertExactAuditPermission(
        permissions,
        {
            resource: 'clients',
            action,
            accessScope: 'own',
        },
    );
}

/**
 * Customer-only transaction boundary.
 *
 * Customer identity is derived from authenticated
 * server context, never request-body identifiers.
 *
 * Controllers must not receive the transaction
 * connection or internal authorization context.
 */
export async function withPrivacyCustomerOperation(
    {
        auth,
        operation,
    } = {},
    performOperation,
) {
    if (typeof performOperation !== 'function') {
        throw new TypeError(
            'Privacy operation callback required.',
        );
    }

    const actor = authorizeAuditCustomer(auth);

    const identity = normalizeSessionIdentity(
        auth,
        actor,
    );

    const authorizedOperation =
        assertCustomerOperation(operation);

    return withTransaction(
        async (connection) => {
            await lockAccessControl(connection);

            await validateCurrentIdentity(
                identity,
                connection,
            );

            await assertCustomerPermission(
                identity,
                authorizedOperation,
                connection,
            );

            const context = Object.freeze({
                auth: identity,
                clientId: identity.actorId,
                operation: authorizedOperation,
            });

            customerContexts.set(context, {
                connection,
            });

            try {
                return await performOperation(context);
            } finally {
                customerContexts.delete(context);
            }
        },
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS
                    .READ_COMMITTED,
        },
    );
}

export function assertPrivacyCustomerContext(
    context,
    expectedOperation,
) {
    if (
        !context ||
        !customerContexts.has(context)
    ) {
        throw new AuthorizationError();
    }

    if (
        expectedOperation !== undefined &&
        context.operation !==
            assertCustomerOperation(expectedOperation)
    ) {
        throw new AuthorizationError();
    }

    return context;
}

export function getPrivacyCustomerConnection(
    context,
) {
    assertPrivacyCustomerContext(context);

    return customerContexts.get(context).connection;
}

/**
 * Defense-in-depth ownership validation.
 *
 * The repository must also restrict the SQL
 * query by authenticated client identity.
 */
export function assertPrivacyCustomerRecord(
    context,
    record,
) {
    assertPrivacyCustomerContext(context);

    if (!record || record.client_id == null) {
        throw new NotFoundError();
    }

    let ownerId;

    try {
        ownerId = assertAuditDatabaseId(
            record.client_id,
        );
    } catch {
        throw new NotFoundError();
    }

    if (ownerId !== context.clientId) {
        throw new NotFoundError();
    }

    return record;
}
