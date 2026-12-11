import {
    queryOne,
} from '../../database/query.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    assertAccountAvailable,
} from '../auth/auth.policy.js';

import {
    assertAdministratorActor,
    assertDatabaseIdentity,
    assertRoleScope,
    ROLE_SCOPE,
} from './roles.policy.js';

import {
    assertManagementPermission,
} from '../permissions/permissions.policy.js';

/**
 * Internal transaction-bound authorization helpers.
 *
 * These helpers do not grant mutation authority.
 * They must be invoked after the shared serialization
 * lock and administrator account lock are acquired.
 */

export const FRESH_AUTHORIZATION_POLICY =
    Object.freeze({
        requireActiveAdministrator: true,
        requireUnlockedAdministrator: true,
        requireCurrentSession: true,
        requireExplicitPermissions: true,
        allowCachedPermissionAuthority: false,
        allowCustomerManagementActor: false,
        allowCrossScopePrivilegeAssignment: false,
    });

function requireTransaction(connection) {
    if (
        !connection
        || typeof connection.execute !== 'function'
        || typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'An explicit transaction connection is required.',
        );
    }

    return connection;
}

function isDatabaseTrue(value) {
    return value === true
        || value === 1
        || value === '1';
}

/**
 * Evaluate account lock state using database time.
 *
 * Avoid comparing database DATETIME strings against
 * the application server's local timezone.
 */
export async function assertCurrentAdministratorAccount(
    identity,
    account,
    connection,
) {
    requireTransaction(connection);

    assertAdministratorActor(identity);
    assertAccountAvailable(account);

    const actorId =
        assertDatabaseIdentity(identity.actorId);

    if (
        assertDatabaseIdentity(account.id) !== actorId
    ) {
        throw new AuthenticationError();
    }

    const current = await queryOne(
        `SELECT
            id,
            public_id,
            status,
            archived_at,
            must_change_password,
            CASE
                WHEN locked_until IS NOT NULL
                 AND locked_until > UTC_TIMESTAMP(6)
                THEN 1
                ELSE 0
            END AS account_locked
         FROM administrators
         WHERE id = ?
         FOR UPDATE`,
        [actorId],
        connection,
    );

    assertAccountAvailable(current);

    if (
        assertDatabaseIdentity(current.id) !== actorId
        || current.public_id !== account.public_id
    ) {
        throw new AuthenticationError();
    }

    if (
        isDatabaseTrue(current.account_locked)
        || isDatabaseTrue(current.must_change_password)
    ) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        actorId,
        actorPublicId: current.public_id,
        accountLocked: false,
        mustChangePassword: false,
    });
}

/**
 * The session must originate from the existing
 * lockReauthenticationSession repository operation.
 *
 * That operation checks ownership, CSRF binding,
 * revocation, absolute expiry and idle expiry.
 */
export function assertCurrentAdministratorSession(
    identity,
    session,
) {
    assertAdministratorActor(identity);

    if (
        !session
        || !session.id
        || !session.public_id
        || session.expires_at == null
        || session.authenticated_at == null
    ) {
        throw new AuthenticationError();
    }

    if (
        assertDatabaseIdentity(session.id)
        !== assertDatabaseIdentity(identity.sessionId)
    ) {
        throw new AuthenticationError();
    }

    return true;
}

/**
 * Validate the freshly resolved authorization snapshot.
 *
 * Both administrator and customer target scopes are
 * supported, but only administrators may manage access.
 */
export function assertFreshManagementAuthority({
    auth,
    targetScope,
    effectiveRoles,
    effectivePermissions,
    requiredPermissions,
}) {
    assertAdministratorActor(auth);
    assertRoleScope(targetScope);

    if (
        !Array.isArray(effectiveRoles)
        || !Array.isArray(effectivePermissions)
        || !Array.isArray(requiredPermissions)
        || requiredPermissions.length === 0
    ) {
        throw new AuthorizationError();
    }

    if (
        auth.mustChangePassword !== false
        || (
            auth.mfaRequired === true
            && auth.mfaVerified !== true
        )
    ) {
        throw new AuthorizationError();
    }

    for (const role of effectiveRoles) {
        if (
            role.role_scope !== ROLE_SCOPE.ADMIN
            || !isDatabaseTrue(role.is_active)
            || role.archived_at != null
        ) {
            throw new AuthorizationError();
        }
    }

    for (const permission of requiredPermissions) {
        assertManagementPermission(
            auth,
            effectivePermissions,
            permission.resource,
            permission.action,
        );
    }

    return true;
}
