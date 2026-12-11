import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    requireFullyAuthenticated,
} from '../auth/session.service.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    assertAuditDatabaseId,
} from './audit.policy.js';

export const AUDIT_SERVICE_ACCESS = Object.freeze({
    ADMINISTRATOR: 'admin',
    CUSTOMER: 'client',
});

const ADMIN_ACTIONS = Object.freeze([
    'read',
    'manage',
]);

/**
 * Validate the server-established authenticated context.
 *
 * This function must never receive authentication
 * information directly from an HTTP request body.
 *
 * Session resolution remains the responsibility of
 * the existing authentication middleware.
 */
export function assertAuditServiceActor(
    auth,
    actorType,
) {
    if (
        !Object.values(AUDIT_SERVICE_ACCESS)
            .includes(actorType)
    ) {
        throw new AuthorizationError();
    }

    if (
        !auth ||
        typeof auth !== 'object' ||
        !auth.actorId ||
        !auth.sessionId
    ) {
        throw new AuthenticationError();
    }

    if (auth.actorType !== actorType) {
        throw new AuthorizationError();
    }

    let actorId;
    let sessionId;

    try {
        actorId = assertAuditDatabaseId(
            auth.actorId,
        );

        sessionId = assertAuditDatabaseId(
            auth.sessionId,
        );
    } catch {
        throw new AuthenticationError();
    }

    let completed = false;

    requireFullyAuthenticated(
        { auth },
        null,
        (error) => {
            if (error) {
                throw error;
            }

            completed = true;
        },
    );

    if (!completed) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        actorType,
        actorId,
        sessionId,
    });
}

/**
 * Require an exact effective permission.
 *
 * No wildcard matching or implicit manage-to-read
 * permission inheritance is permitted.
 */
export function assertExactAuditPermission(
    permissions,
    {
        resource,
        action,
        accessScope,
    },
) {
    if (!Array.isArray(permissions)) {
        throw new AuthorizationError();
    }

    const permitted = permissions.some(
        (permission) =>
            permission &&
            permission.resource === resource &&
            permission.action === action &&
            permission.accessScope === accessScope,
    );

    if (!permitted) {
        throw new AuthorizationError();
    }

    return true;
}

/**
 * Authorize administrator audit operations.
 *
 * Effective permissions are loaded from the
 * database rather than relying exclusively on
 * permissions captured in the request context.
 */
export async function authorizeAuditAdministrator(
    auth,
    action = 'read',
    executor,
) {
    const actor = assertAuditServiceActor(
        auth,
        AUDIT_SERVICE_ACCESS.ADMINISTRATOR,
    );

    if (!ADMIN_ACTIONS.includes(action)) {
        throw new AuthorizationError();
    }

    const permissions =
        await listEffectivePermissions(
            actor.actorType,
            actor.actorId,
            executor,
        );

    assertExactAuditPermission(
        permissions,
        {
            resource: 'audit',
            action,
            accessScope: 'all',
        },
    );

    return actor;
}

/**
 * Authorize customer-owned operations.
 *
 * The customer identity originates exclusively
 * from the authenticated server context.
 *
 * This does not authorize access to internal
 * audit logs or administrator security events.
 */
export function authorizeAuditCustomer(auth) {
    return assertAuditServiceActor(
        auth,
        AUDIT_SERVICE_ACCESS.CUSTOMER,
    );
}

/**
 * Enforce customer ownership when a service
 * operates on an already retrieved record.
 *
 * Repository queries must independently enforce
 * the same ownership boundary.
 */
export function assertAuditCustomerOwnership(
    auth,
    ownerId,
) {
    const actor = authorizeAuditCustomer(auth);

    let normalizedOwner;

    try {
        normalizedOwner = assertAuditDatabaseId(
            ownerId,
        );
    } catch {
        throw new AuthorizationError();
    }

    if (
        String(actor.actorId) !==
        String(normalizedOwner)
    ) {
        throw new AuthorizationError();
    }

    return actor;
}