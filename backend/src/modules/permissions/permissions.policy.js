import {
    PERMISSION_RESOURCE_ACTIONS,
} from '../../constants/permissions.constants.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    BusinessRuleError,
} from '../../errors/business.error.js';

import {
    ROLE_SCOPE,
    ROLE_POLICY,
    assertRoleScope,
    assertAdministratorActor,
    assertMutableRole,
} from '../roles/roles.policy.js';

export const PERMISSION_ACCESS_SCOPE = Object.freeze({
    OWN: 'own',
    ASSIGNED: 'assigned',
    ALL: 'all',
});

export const PERMISSION_ASSIGNMENT_CHANGE = Object.freeze({
    GRANTED: 'granted',
    REVOKED: 'revoked',
});

export const PERMISSION_MANAGEMENT_PERMISSIONS =
    Object.freeze({
        READ: 'permissions.read',
        MANAGE: 'permissions.manage',
    });

export const PERMISSION_POLICY = Object.freeze({
    allowWildcard: false,
    allowDirectAccountPermissions: false,
    allowCrossScopeGrants: false,
    allowSystemRolePermissionMutation: false,
    allowRuntimeCatalogueCreation: false,
    allowRuntimeCatalogueDeletion: false,
    requireFreshEffectivePermissions: true,
    requireExplicitDelegationAuthority: true,
    requireTransactionalHistory: true,
    requireTransactionalAudit: true,
    maximumPermissionsPerRole:
        ROLE_POLICY.maximumPermissionsPerRole,
});

/**
 * Customer permissions are deliberately restricted to
 * the existing customer access-control seed catalogue.
 */
export const CLIENT_PERMISSION_ACTIONS = Object.freeze({
    auth: Object.freeze(['read', 'manage']),
    dashboard: Object.freeze(['read']),
    properties: Object.freeze(['read']),
    'property-sales': Object.freeze(['read']),
    construction: Object.freeze(['read', 'create']),
    projects: Object.freeze(['read']),
    milestones: Object.freeze(['read']),
    clients: Object.freeze(['read', 'update']),
    enquiries: Object.freeze(['read', 'create']),
    appointments: Object.freeze(['read', 'create']),
    quotations: Object.freeze(['read']),
    contracts: Object.freeze(['read']),
    invoices: Object.freeze(['read']),
    payments: Object.freeze(['read']),
    documents: Object.freeze(['read']),
    notifications: Object.freeze(['read', 'update']),
});

export function assertPermissionAccessScope(
    permissionScope,
    accessScope,
) {
    assertRoleScope(permissionScope);

    if (
        !Object.values(PERMISSION_ACCESS_SCOPE)
            .includes(accessScope)
    ) {
        throw new BusinessRuleError();
    }

    if (
        permissionScope === ROLE_SCOPE.CLIENT
        && accessScope !== PERMISSION_ACCESS_SCOPE.OWN
    ) {
        throw new AuthorizationError();
    }

    return accessScope;
}

export function assertPermissionResourceAction(
    permissionScope,
    resource,
    action,
) {
    assertRoleScope(permissionScope);

    if (
        typeof resource !== 'string'
        || typeof action !== 'string'
        || resource.includes('*')
        || action.includes('*')
    ) {
        throw new BusinessRuleError();
    }

    const catalogue =
        permissionScope === ROLE_SCOPE.ADMIN
            ? PERMISSION_RESOURCE_ACTIONS
            : CLIENT_PERMISSION_ACTIONS;

    if (
        !Object.hasOwn(catalogue, resource)
        || !catalogue[resource].includes(action)
    ) {
        throw new BusinessRuleError();
    }

    return true;
}

export function normalizePermissionRecord(permission) {
    if (
        !permission
        || typeof permission !== 'object'
        || Array.isArray(permission)
    ) {
        throw new BusinessRuleError();
    }

    const permissionScope =
        permission.permission_scope
        ?? permission.permissionScope;

    const accessScope =
        permission.access_scope
        ?? permission.accessScope;

    const {
        resource,
        action,
    } = permission;

    assertPermissionResourceAction(
        permissionScope,
        resource,
        action,
    );

    assertPermissionAccessScope(
        permissionScope,
        accessScope,
    );

    return Object.freeze({
        permissionScope,
        resource,
        action,
        accessScope,
    });
}

export function assertRolePermissionCompatibility(
    role,
    permission,
) {
    assertMutableRole(role);

    const normalized =
        normalizePermissionRecord(permission);

    const roleScope =
        role.role_scope ?? role.roleScope;

    assertRoleScope(roleScope);

    if (roleScope !== normalized.permissionScope) {
        throw new AuthorizationError();
    }

    const active =
        permission.is_active ?? permission.isActive;

    if (![1, '1', true].includes(active)) {
        throw new BusinessRuleError();
    }

    return normalized;
}

/**
 * Exact-match authorization, consistent with the
 * existing authorization middleware.
 *
 * No wildcard or implicit access-scope inheritance.
 */
export function hasExactPermission(
    permissions,
    {
        resource,
        action,
        accessScope,
    },
) {
    if (
        !Array.isArray(permissions)
        || typeof resource !== 'string'
        || typeof action !== 'string'
        || !Object.values(PERMISSION_ACCESS_SCOPE)
            .includes(accessScope)
        || resource.includes('*')
        || action.includes('*')
    ) {
        return false;
    }

    return permissions.some(
        (permission) =>
            permission?.resource === resource
            && permission?.action === action
            && permission?.accessScope === accessScope,
    );
}

/**
 * effectivePermissions must be loaded from the
 * authoritative database within the mutation transaction.
 */
export function assertManagementPermission(
    auth,
    effectivePermissions,
    resource,
    action = 'manage',
) {
    assertAdministratorActor(auth);

    if (
        !['roles', 'permissions', 'administrators', 'clients', 'audit']
            .includes(resource)
        || !['read', 'manage', 'update'].includes(action)
    ) {
        throw new AuthorizationError();
    }

    assertPermissionResourceAction(
        ROLE_SCOPE.ADMIN,
        resource,
        action,
    );

    if (
        !hasExactPermission(
            effectivePermissions,
            {
                resource,
                action,
                accessScope: PERMISSION_ACCESS_SCOPE.ALL,
            },
        )
    ) {
        throw new AuthorizationError();
    }

    return true;
}

/**
 * An administrator cannot delegate an administrator
 * permission that they do not currently possess.
 *
 * Customer permission delegation requires a separate
 * customer-role management authorization check.
 */
export function assertPermissionDelegationAuthority({
    auth,
    effectivePermissions,
    permission,
}) {
    assertManagementPermission(
        auth,
        effectivePermissions,
        'permissions',
        'manage',
    );

    const normalized =
        normalizePermissionRecord(permission);

    if (normalized.permissionScope === ROLE_SCOPE.ADMIN) {
        if (
            !hasExactPermission(
                effectivePermissions,
                normalized,
            )
        ) {
            throw new AuthorizationError();
        }
    } else {
        assertManagementPermission(
            auth,
            effectivePermissions,
            'roles',
            'manage',
        );

        assertManagementPermission(
            auth,
            effectivePermissions,
            'clients',
            'update',
        );
    }

    return normalized;
}

export function assertPermissionDelegationSet({
    auth,
    effectivePermissions,
    permissions,
}) {
    if (
        !Array.isArray(permissions)
        || permissions.length
            > PERMISSION_POLICY.maximumPermissionsPerRole
    ) {
        throw new BusinessRuleError();
    }

    const normalized = [];
    const identities = new Set();

    for (const permission of permissions) {
        const entry =
            assertPermissionDelegationAuthority({
                auth,
                effectivePermissions,
                permission,
            });

        const identity = JSON.stringify([
            entry.permissionScope,
            entry.resource,
            entry.action,
            entry.accessScope,
        ]);

        if (identities.has(identity)) {
            throw new BusinessRuleError();
        }

        identities.add(identity);
        normalized.push(entry);
    }

    return Object.freeze(normalized);
}

export function assertPermissionCapacity(
    resultingCount,
) {
    if (
        !Number.isSafeInteger(resultingCount)
        || resultingCount < 0
        || resultingCount
            > PERMISSION_POLICY.maximumPermissionsPerRole
    ) {
        throw new BusinessRuleError();
    }

    return true;
}
