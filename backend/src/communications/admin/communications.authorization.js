import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    lockAccount,
} from '../../modules/auth/auth.repository.js';

import {
    assertAccountAvailable,
} from '../../modules/auth/auth.policy.js';

import {
    lockReauthenticationSession,
    getReauthenticationLockState,
} from '../../modules/auth/reauthentication.repository.js';

import {
    findMfaMethod,
} from '../../modules/auth/mfa.repository.js';

import {
    lockAccessControl,
} from '../../modules/roles/roles.repository.js';

import {
    listEffectivePermissions,
} from '../../modules/permissions/permissions.repository.js';

import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    assertCommunicationPublicId,
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    requireNewsletterTransaction,
} from '../newsletter/newsletter.policy.js';

const OPERATIONS = Object.freeze({
    newsletter: Object.freeze(['read']),
    communication_templates: Object.freeze([
        'read',
        'create',
        'update',
        'activate',
        'deactivate',
    ]),
    communication_messages: Object.freeze(['read']),
    campaigns: Object.freeze([
        'read',
        'create',
        'update',
        'schedule',
        'cancel',
        'recovery_read',
        'recovery_pause',
        'recovery_resume',
    ]),
});

function normalizeIdentity(auth) {
    if (
        !auth ||
        auth.actorType !== 'admin' ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType: 'admin',

        actorId: normalizeCommunicationDatabaseId(
            auth.actorId,
        ),

        actorPublicId: assertCommunicationPublicId(
            auth.actorPublicId,
        ),

        sessionId: normalizeCommunicationDatabaseId(
            auth.sessionId,
        ),

        sessionPublicId: assertCommunicationPublicId(
            auth.sessionPublicId,
        ),

        csrfTokenHash: auth.csrfTokenHash,
    });
}

export async function authorizeCommunicationsAdministrator(
    {
        resource,
        operation,
        auth,
        auditContext,
    },
    connection,
) {
    requireNewsletterTransaction(connection);

    if (
        !Object.hasOwn(OPERATIONS, resource) ||
        !OPERATIONS[resource].includes(operation)
    ) {
        throw new AuthorizationError();
    }

    const identity = normalizeIdentity(auth);
    const context = assertAuditContext(auditContext);

    if (
        context.source !== 'http' ||
        context.actorType !== 'admin' ||
        normalizeCommunicationDatabaseId(
            context.administratorId,
        ) !== identity.actorId
    ) {
        throw new AuthorizationError();
    }

    await lockAccessControl(connection);

    const account = await lockAccount(
        'admin',
        identity.actorId,
        connection,
    );

    assertAccountAvailable(account);

    if (
        account.public_id !== identity.actorPublicId ||
        account.status !== 'active' ||
        account.archived_at != null ||
        Number(account.must_change_password) !== 0
    ) {
        throw new AuthorizationError();
    }

    const session = await lockReauthenticationSession(
        identity,
        connection,
    );

    if (
        !session ||
        session.public_id !== identity.sessionPublicId ||
        session.authenticated_at == null ||
        normalizeCommunicationDatabaseId(
            session.id,
        ) !== identity.sessionId
    ) {
        throw new AuthenticationError();
    }

    const lockState = await getReauthenticationLockState(
        'admin',
        identity.actorId,
        connection,
    );

    if (
        !lockState ||
        ![null, 0].includes(lockState.locked)
    ) {
        throw new AuthorizationError();
    }

    const method = await findMfaMethod(
        'admin',
        identity.actorId,
        connection,
        { lock: true },
    );

    if (
        session.mfa_verified_at == null ||
        !method ||
        Number(method.is_enabled) !== 1 ||
        method.verified_at == null ||
        method.disabled_at != null
    ) {
        throw new AuthorizationError();
    }

    const permissions = await listEffectivePermissions(
        'admin',
        identity.actorId,
        connection,
    );

    if (
        !Array.isArray(permissions) ||
        !permissions.some(
            permission =>
                permission.resource === resource &&
                permission.action === operation &&
                permission.accessScope === 'all',
        )
    ) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        authorized: true,
        administratorId: identity.actorId,
        resource,
        operation,
        deliveryAuthorized: false,
    });
}

export const COMMUNICATIONS_AUTHORIZATION_CAPABILITIES =
    Object.freeze({
        freshPermissionResolution: true,
        currentAccountVerification: true,
        currentSessionVerification: true,
        mfaVerifiedSessionRequired: true,
        explicitPermissionRequired: true,
        cachedPermissionAuthority: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
    });
