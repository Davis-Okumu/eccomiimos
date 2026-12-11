import { config } from '../../config/env.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    AuthenticationError,
    InvalidCredentialsError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    RateLimitError,
} from '../../errors/rate-limit.error.js';

import {
    verifyPassword,
} from '../../utils/password.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    lockAccount,
    recordLoginAttempt,
} from '../auth/auth.repository.js';

import {
    assertAccountAvailable,
} from '../auth/auth.policy.js';

import {
    lockReauthenticationSession,
    countReauthenticationFailures,
    getReauthenticationLockState,
} from '../auth/reauthentication.repository.js';

import {
    REAUTHENTICATION_POLICY,
} from '../auth/reauthentication.policy.js';

import {
    findMfaMethod,
} from '../auth/mfa.repository.js';

import {
    verifyFreshMfaProof,
} from '../auth/mfa-proof.service.js';

import {
    lockAccessControl,
} from '../roles/roles.repository.js';

import {
    assertAuditServiceActor,
    authorizeAuditAdministrator,
} from './audit-authorization.service.js';

import {
    assertAuditAction,
    normalizeAuditRequestId,
    normalizeAuditIpAddress,
    normalizeAuditResourceId,
} from './audit.policy.js';

import {
    sanitizeAuditMetadata,
} from './audit.sanitizer.js';

import {
    recordAuditEvent,
} from './audit.service.js';

/**
 * Dedicated transaction boundary for administrative
 * audit, security and privacy management.
 *
 * This module does not grant role-management authority.
 * It shares the existing access-control serialization
 * lock to prevent concurrent permission modifications
 * from invalidating transactional authorization.
 */

export const AUDIT_MANAGEMENT_TRANSACTION_POLICY =
    Object.freeze({
        requireAdministrator: true,
        requireFreshPermission: true,
        requireCurrentPassword: true,
        requireFreshTotp: true,
        requireTransactionalAudit: true,
        requireMutationReasonCode: true,
        allowRecoveryCode: false,
        allowCustomerManagement: false,
        allowAutomaticDisposal: false,
        allowAutomaticRetry: false,
        maximumPasswordBytes: 1024,
    });

export const AUDIT_MANAGEMENT_OPERATION =
    Object.freeze({
        RESOLVE_SECURITY_EVENT:
            'resolve_security_event',

        ASSIGN_PRIVACY_REQUEST:
            'assign_privacy_request',

        VERIFY_PRIVACY_REQUEST:
            'verify_privacy_request',

        TRANSITION_PRIVACY_REQUEST:
            'transition_privacy_request',

        UPDATE_PRIVACY_REQUEST_DEADLINE:
            'update_privacy_request_deadline',

        CREATE_RETENTION_POLICY:
            'create_retention_policy',

        UPDATE_RETENTION_POLICY:
            'update_retention_policy',
    });

const operationDefinitions = Object.freeze({
    resolve_security_event: Object.freeze({
        resourceType: 'security_events',
        action: 'status_changed',
    }),

    assign_privacy_request: Object.freeze({
        resourceType: 'data_subject_requests',
        action: 'update',
    }),

    verify_privacy_request: Object.freeze({
        resourceType: 'data_subject_requests',
        action: 'status_changed',
    }),

    transition_privacy_request: Object.freeze({
        resourceType: 'data_subject_requests',
        action: 'status_changed',
    }),

    update_privacy_request_deadline: Object.freeze({
        resourceType: 'data_subject_requests',
        action: 'update',
    }),

    create_retention_policy: Object.freeze({
        resourceType: 'data_retention_policies',
        action: 'create',
    }),

    update_retention_policy: Object.freeze({
        resourceType: 'data_retention_policies',
        action: 'settings_changed',
    }),
});

const activeContexts = new WeakMap();

function getOperationDefinition(operation) {
    if (
        typeof operation !== 'string' ||
        !Object.hasOwn(
            operationDefinitions,
            operation,
        )
    ) {
        throw new AuthorizationError();
    }

    return operationDefinitions[operation];
}

function normalizeReasonCode(reasonCode) {
    if (
        typeof reasonCode !== 'string' ||
        !/^[A-Z][A-Z0-9_]{0,99}$/.test(reasonCode)
    ) {
        throw new TypeError(
            'A valid audit mutation reason code is required.',
        );
    }

    return reasonCode;
}

function normalizeIdentity(auth) {
    const actor = assertAuditServiceActor(
        auth,
        'admin',
    );

    if (
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash) ||
        typeof auth.actorPublicId !== 'string' ||
        typeof auth.sessionPublicId !== 'string'
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType: 'admin',
        actorId: actor.actorId,
        sessionId: actor.sessionId,
        actorPublicId: auth.actorPublicId,
        sessionPublicId: auth.sessionPublicId,
        csrfTokenHash: auth.csrfTokenHash,
        mfaVerified: auth.mfaVerified === true,
        mfaRequired: auth.mfaRequired === true,
        mustChangePassword:
            auth.mustChangePassword === true,
    });
}

function validCredentials(password, code) {
    return (
        typeof password === 'string' &&
        password.length > 0 &&
        Buffer.byteLength(password, 'utf8') <=
            AUDIT_MANAGEMENT_TRANSACTION_POLICY
                .maximumPasswordBytes &&
        typeof code === 'string' &&
        /^\d{6}$/.test(code)
    );
}

async function recordCredentialFailure({
    identity,
    account,
    requestId,
    ipAddress,
    connection,
}) {
    const result = await recordLoginAttempt(
        'admin',
        {
            accountId: identity.actorId,

            identifierHash: hashToken(
                `admin:${account.email}`,
                config.security.authCodePepper,
            ),

            ipAddress,
            outcome: 'failure',
            failureCode: 'INVALID_REAUTHENTICATION',
            requestId,
        },
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Failed to persist audit reauthentication attempt.',
        );
    }

    const audit = await recordAuditEvent({
        auth: identity,
        action: 'login_failed',
        resourceType: 'audit',
        outcome: 'failure',
        severity: 'warning',
        requestId,
        ipAddress,
        metadata: {
            reasonCode: 'INVALID_REAUTHENTICATION',
        },
    }, connection);

    if (audit.affectedRows !== 1) {
        throw new Error(
            'Failed to record reauthentication audit.',
        );
    }

    return Object.freeze({
        authenticated: false,
    });
}

async function validateCurrentAdministrator(
    identity,
    connection,
) {
    const account = await lockAccount(
        'admin',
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

    if (session.mfa_verified_at == null) {
        throw new AuthorizationError();
    }

    const lockState =
        await getReauthenticationLockState(
            'admin',
            identity.actorId,
            connection,
        );

    if (
        !lockState ||
        Number(lockState.locked ?? 0) === 1
    ) {
        throw new InvalidCredentialsError();
    }

    // Never authorize using cached request permissions.
    await authorizeAuditAdministrator(
        identity,
        'manage',
        connection,
    );

    return account;
}

async function verifyManagementCredentials({
    identity,
    account,
    currentPassword,
    code,
    requestId,
    ipAddress,
    connection,
}) {
    const failures =
        await countReauthenticationFailures(
            'admin',
            identity.actorId,
            connection,
        );

    if (
        !Number.isSafeInteger(failures) ||
        failures < 0
    ) {
        throw new Error(
            'Invalid reauthentication failure count.',
        );
    }

    if (
        failures >=
        REAUTHENTICATION_POLICY.maximumAttempts
    ) {
        throw new RateLimitError(
            REAUTHENTICATION_POLICY.attemptWindowSeconds,
        );
    }

    const method = await findMfaMethod(
        'admin',
        identity.actorId,
        connection,
        { lock: true },
    );

    if (
        !method ||
        Number(method.is_enabled) !== 1 ||
        method.verified_at == null ||
        method.disabled_at != null
    ) {
        throw new AuthorizationError();
    }

    const failureContext = {
        identity,
        account,
        requestId,
        ipAddress,
        connection,
    };

    if (!validCredentials(currentPassword, code)) {
        return recordCredentialFailure(
            failureContext,
        );
    }

    const passwordVerified =
        typeof account.password_hash === 'string' &&
        await verifyPassword(
            account.password_hash,
            currentPassword,
        );

    if (!passwordVerified) {
        return recordCredentialFailure(
            failureContext,
        );
    }

    const mfaVerified =
        await verifyFreshMfaProof({
            auth: identity,
            method,
            code,
            connection,
        });

    if (mfaVerified !== true) {
        return recordCredentialFailure(
            failureContext,
        );
    }

    return Object.freeze({
        authenticated: true,
    });
}

/**
 * Reject fabricated, expired or completed contexts.
 */

export function assertAuditManagementContext(context) {
    if (
        !context ||
        typeof context !== 'object' ||
        !activeContexts.has(context)
    ) {
        throw new AuthorizationError();
    }

    return true;
}

/**
 * Obtain the originating transaction connection.
 *
 * Intended exclusively for trusted internal services.
 * Controllers must never receive this connection.
 */

export function getAuditManagementConnection(context) {
    assertAuditManagementContext(context);

    return activeContexts.get(context).connection;
}

/**
 * Record the mandatory successful mutation audit.
 *
 * Action and resource type are determined by the
 * coordinator's operation catalogue, not HTTP input.
 */

export async function recordAuditManagementMutation(
    context,
    {
        resourceId,
        affectedCount = 1,
        changedFieldCount,
    } = {},
) {
    assertAuditManagementContext(context);

    const state = activeContexts.get(context);

    if (
        state.auditRecorded ||
        state.auditInProgress
    ) {
        throw new AuthorizationError();
    }

    const normalizedResourceId =
        normalizeAuditResourceId(resourceId);

    if (
        normalizedResourceId === null ||
        affectedCount !== 1
    ) {
        throw new TypeError(
            'A single affected audit resource is required.',
        );
    }

    if (
        changedFieldCount !== undefined &&
        (
            !Number.isSafeInteger(changedFieldCount) ||
            changedFieldCount < 1
        )
    ) {
        throw new TypeError(
            'Invalid changed field count.',
        );
    }

    const metadata = {
        reasonCode: context.reasonCode,
        affectedCount,
    };

    if (changedFieldCount !== undefined) {
        metadata.changedFieldCount =
            changedFieldCount;
    }

    const safeMetadata =
        sanitizeAuditMetadata(metadata);

    state.auditInProgress = true;

    try {
        const result = await recordAuditEvent({
            auth: context.auth,

            action: assertAuditAction(
                state.definition.action,
            ),

            resourceType:
                state.definition.resourceType,

            resourceId: normalizedResourceId,
            outcome: 'success',
            severity: 'info',
            requestId: context.requestId,
            ipAddress: context.ipAddress,
            metadata: safeMetadata,
        }, state.connection);

        if (result.affectedRows !== 1) {
            throw new Error(
                'Mandatory audit mutation record failed.',
            );
        }

        state.auditRecorded = true;

        return true;
    } finally {
        state.auditInProgress = false;
    }
}

/**
 * Execute a privileged audit management mutation.
 *
 * Lock order:
 *   1. Shared access-control serialization row.
 *   2. Administrator account.
 *   3. Administrator session.
 *   4. Administrator MFA method.
 *   5. Target business resource.
 *
 * Credential failures are committed before the
 * public authentication error is raised.
 *
 * A successful business mutation and its audit
 * record must commit on the same connection.
 */

export async function withAuditManagementMutation(
    {
        auth,
        operation,
        reasonCode,
        currentPassword,
        code,
        requestId = null,
        ipAddress = null,
    } = {},
    performMutation,
) {
    if (typeof performMutation !== 'function') {
        throw new TypeError(
            'Audit management mutation callback required.',
        );
    }

    const identity = normalizeIdentity(auth);

    const definition =
        getOperationDefinition(operation);

    const normalizedReason =
        normalizeReasonCode(reasonCode);

    const normalizedRequestId =
        normalizeAuditRequestId(requestId);

    const normalizedIpAddress =
        normalizeAuditIpAddress(ipAddress);

    const result = await withTransaction(
        async (connection) => {
            await lockAccessControl(connection);

            const account =
                await validateCurrentAdministrator(
                    identity,
                    connection,
                );

            const credentials =
                await verifyManagementCredentials({
                    identity,
                    account,
                    currentPassword,
                    code,
                    requestId: normalizedRequestId,
                    ipAddress: normalizedIpAddress,
                    connection,
                });

            if (!credentials.authenticated) {
                return {
                    authenticated: false,
                };
            }

            const context = Object.freeze({
                auth: identity,
                operation,
                reasonCode: normalizedReason,
                requestId: normalizedRequestId,
                ipAddress: normalizedIpAddress,
            });

            const state = {
                connection,
                definition,
                auditRecorded: false,
                auditInProgress: false,
            };

            activeContexts.set(context, state);

            try {
                const data =
                    await performMutation(context);

                if (
                    !state.auditRecorded ||
                    state.auditInProgress
                ) {
                    throw new Error(
                        'Audit management mutation requires a completed audit record.',
                    );
                }

                return {
                    authenticated: true,
                    data,
                };
            } finally {
                activeContexts.delete(context);
            }
        },
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS
                    .READ_COMMITTED,
        },
    );

    if (!result.authenticated) {
        throw new InvalidCredentialsError();
    }

    return result.data;
}