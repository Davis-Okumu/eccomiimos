import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    BusinessRuleError,
} from '../../errors/business.error.js';

import {
    queryOne,
} from '../../database/query.js';

import {
    ROLE_SCOPE,
    assertDatabaseIdentity,
    assertRoleScope,
    assertMutableRole,
    assertAssignableRole,
    assertSuperAdminRoleAuthority,
    assertSuperAdminContinuity,
    assertAssignmentExpiry,
    isProtectedSystemRole,
} from './roles.policy.js';

import {
    assertAccessControlContext,
    getAccessControlConnection,
    requireAccessControlPermission,
} from './access-control.transaction.js';

import {
    lockRoleById,
    lockRoleAccountById,
    countRemainingSuperAdministrators,
} from './roles.repository.js';

import {
    listRolePermissions,
    lockPermissionById,
} from '../permissions/permissions.repository.js';

import {
    normalizePermissionRecord,
    assertPermissionDelegationAuthority,
    assertRolePermissionCompatibility,
    hasExactPermission,
} from '../permissions/permissions.policy.js';

/**
 * Shared privilege escalation prevention.
 *
 * All database checks must execute inside the
 * originating access-control transaction.
 *
 * These helpers do not write database records.
 * Passing a guard does not authorize persistence.
 */

export const PRIVILEGE_ESCALATION_POLICY =
    Object.freeze({
        allowSelfAssignment: false,
        allowSelfRevocation: false,
        allowSelfAssignmentExpiryChange: false,
        allowOwnRoleMutation: false,
        allowCrossScopeAssignment: false,
        allowUnownedPermissionDelegation: false,
        allowSystemRoleMutation: false,
        allowExpiringSuperAdministrator: false,
        requireSuperAdminForSecurityDelegation: true,
        requireSuperAdminForProtectedAccounts: true,
        requireSuperAdminContinuity: true,
    });

export const SECURITY_SENSITIVE_RESOURCES =
    Object.freeze([
        'auth',
        'administrators',
        'roles',
        'permissions',
        'settings',
    ]);

const assignmentOperations = new Set([
    'assign',
    'revoke',
    'update_expiry',
]);

function isDatabaseTrue(value) {
    return value === true
        || value === 1
        || value === '1';
}

function assertTargetScope(context, scope) {
    assertAccessControlContext(context);
    assertRoleScope(scope);

    if (context.targetScope !== scope) {
        throw new AuthorizationError();
    }

    return scope;
}

function requireScopeManagement(context, scope) {
    assertTargetScope(context, scope);

    requireAccessControlPermission(
        context,
        'roles',
        'manage',
    );

    requireAccessControlPermission(
        context,
        scope === ROLE_SCOPE.ADMIN
            ? 'administrators'
            : 'clients',
        'update',
    );
}

function requireSuperAdministrator(context) {
    assertAccessControlContext(context);

    return assertSuperAdminRoleAuthority(
        context.effectiveRoles,
    );
}

/**
 * Prevent direct self-role assignment changes.
 *
 * Administrator and customer database identifiers
 * occupy different identity namespaces.
 */
export function assertNotSelfAccessControlTarget(
    context,
    scope,
    accountId,
) {
    assertTargetScope(context, scope);

    const targetId =
        assertDatabaseIdentity(accountId);

    if (
        scope === ROLE_SCOPE.ADMIN
        && targetId === assertDatabaseIdentity(
            context.auth.actorId,
        )
    ) {
        throw new AuthorizationError();
    }

    return targetId;
}

/**
 * Protect all roles assigned to the acting
 * administrator, including inactive or expired
 * assignments that could later become effective.
 */
export async function assertRoleNotAssignedToActor(
    context,
    roleId,
) {
    const connection =
        getAccessControlConnection(context);

    const normalizedRoleId =
        assertDatabaseIdentity(roleId);

    if (context.targetScope !== ROLE_SCOPE.ADMIN) {
        return true;
    }

    const assignment = await queryOne(
        `SELECT id
         FROM administrator_roles
         WHERE administrator_id = ?
           AND role_id = ?
           AND assignment_scope = 'admin'
         LIMIT 1
         FOR UPDATE`,
        [
            context.auth.actorId,
            normalizedRoleId,
        ],
        connection,
    );

    if (assignment) {
        throw new AuthorizationError();
    }

    return true;
}

/**
 * Restrict delegation of security-sensitive
 * administrator permissions.
 *
 * Customer auth permissions remain subject to
 * the existing customer-only permission catalogue.
 */
export function assertSecurityPermissionDelegation(
    context,
    permission,
) {
    assertAccessControlContext(context);

    const normalized =
        assertPermissionDelegationAuthority({
            auth: context.auth,
            effectivePermissions:
                context.effectivePermissions,
            permission,
        });

    assertTargetScope(
        context,
        normalized.permissionScope,
    );

    if (
        normalized.permissionScope === ROLE_SCOPE.ADMIN
        && SECURITY_SENSITIVE_RESOURCES.includes(
            normalized.resource,
        )
    ) {
        requireSuperAdministrator(context);
    }

    return normalized;
}

/**
 * Check every permission carried by a role.
 *
 * This is also used before restoring or activating
 * an existing role and before assigning a role
 * to another account.
 */
export async function assertRoleDelegationAuthority(
    context,
    roleId,
) {
    const connection =
        getAccessControlConnection(context);

    const scope = context.targetScope;

    requireScopeManagement(context, scope);

    const role = await lockRoleById(
        scope,
        assertDatabaseIdentity(roleId),
        connection,
    );

    if (!role || role.role_scope !== scope) {
        throw new AuthorizationError();
    }

    if (
        isProtectedSystemRole(role)
        && scope === ROLE_SCOPE.ADMIN
    ) {
        requireSuperAdministrator(context);
    }

    const permissions = await listRolePermissions(
        scope,
        role.id,
        connection,
    );

    if (!Array.isArray(permissions)) {
        throw new AuthorizationError();
    }

    for (const permission of permissions) {
        assertSecurityPermissionDelegation(
            context,
            permission,
        );
    }

    return Object.freeze({
        roleId: assertDatabaseIdentity(role.id),
        scope,
        permissionCount: permissions.length,
    });
}

/**
 * Verify that a role can be modified without
 * altering the acting administrator's own access.
 */
export async function assertRoleMutationSafety(
    context,
    roleId,
) {
    const connection =
        getAccessControlConnection(context);

    const scope = context.targetScope;

    requireScopeManagement(context, scope);

    const role = await lockRoleById(
        scope,
        assertDatabaseIdentity(roleId),
        connection,
    );

    if (!role || role.role_scope !== scope) {
        throw new AuthorizationError();
    }

    assertMutableRole(role);

    await assertRoleNotAssignedToActor(
        context,
        role.id,
    );

    await assertRoleDelegationAuthority(
        context,
        role.id,
    );

    return role;
}

/**
 * Verify a permission grant or revocation.
 *
 * Revocation may remove an inactive permission.
 * Grants must satisfy the existing active-permission
 * and role compatibility requirements.
 */
export async function assertRolePermissionMutationSafety(
    context,
    {
        roleId,
        permissionId,
        operation,
    },
) {
    if (!['grant', 'revoke'].includes(operation)) {
        throw new BusinessRuleError();
    }

    const connection =
        getAccessControlConnection(context);

    requireAccessControlPermission(
        context,
        'permissions',
        'manage',
    );

    const role = await assertRoleMutationSafety(
        context,
        roleId,
    );

    const permission = await lockPermissionById(
        context.targetScope,
        assertDatabaseIdentity(permissionId),
        connection,
    );

    if (!permission) {
        throw new AuthorizationError();
    }

    const normalized =
        assertSecurityPermissionDelegation(
            context,
            permission,
        );

    if (normalized.permissionScope !== role.role_scope) {
        throw new AuthorizationError();
    }

    if (operation === 'grant') {
        assertAssignableRole(
            role,
            context.targetScope,
        );

        assertRolePermissionCompatibility(
            role,
            permission,
        );
    }

    return Object.freeze({
        role,
        permission,
        operation,
    });
}

/**
 * Prevent delegated administrators from changing
 * access for accounts that hold super_admin.
 *
 * Include expired assignments defensively.
 */
export async function assertProtectedAccountAuthority(
    context,
    accountId,
) {
    const connection =
        getAccessControlConnection(context);

    const scope = context.targetScope;

    const targetId =
        assertNotSelfAccessControlTarget(
            context,
            scope,
            accountId,
        );

    if (scope !== ROLE_SCOPE.ADMIN) {
        return true;
    }

    const protectedAssignment = await queryOne(
        `SELECT ar.id
         FROM administrator_roles ar
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE ar.administrator_id = ?
           AND ar.assignment_scope = 'admin'
           AND r.code = 'super_admin'
         LIMIT 1
         FOR UPDATE`,
        [targetId],
        connection,
    );

    if (protectedAssignment) {
        requireSuperAdministrator(context);
    }

    return true;
}

/**
 * Verify a proposed account role assignment,
 * revocation or assignment-expiry update.
 *
 * Lock order: account before role before assignment.
 */
export async function assertAccountRoleMutationSafety(
    context,
    {
        accountId,
        roleId,
        operation,
        expiresAt = null,
    },
) {
    if (!assignmentOperations.has(operation)) {
        throw new BusinessRuleError();
    }

    const connection =
        getAccessControlConnection(context);

    const scope = context.targetScope;

    requireScopeManagement(context, scope);

    const targetId =
        assertNotSelfAccessControlTarget(
            context,
            scope,
            accountId,
        );

    const account = await lockRoleAccountById(
        scope,
        targetId,
        connection,
    );

    if (!account) {
        throw new AuthorizationError();
    }

    if (
        operation !== 'revoke'
        && (
            account.status !== 'active'
            || account.archived_at != null
        )
    ) {
        throw new BusinessRuleError();
    }

    const role = await lockRoleById(
        scope,
        assertDatabaseIdentity(roleId),
        connection,
    );

    if (!role || role.role_scope !== scope) {
        throw new AuthorizationError();
    }

    await assertProtectedAccountAuthority(
        context,
        targetId,
    );

    if (
        scope === ROLE_SCOPE.ADMIN
        && isProtectedSystemRole(role)
    ) {
        requireSuperAdministrator(context);
    }

    if (operation !== 'revoke') {
        assertAssignableRole(role, scope);
    }

    await assertRoleDelegationAuthority(
        context,
        role.id,
    );

    const normalizedExpiry =
        operation === 'revoke'
            ? null
            : assertAssignmentExpiry(
                expiresAt,
                { roleCode: role.code },
            );

    if (
        scope === ROLE_SCOPE.ADMIN
        && role.code === 'super_admin'
    ) {
        requireSuperAdministrator(context);

        if (normalizedExpiry !== null) {
            throw new BusinessRuleError();
        }

        if (operation === 'revoke') {
            const remaining =
                await countRemainingSuperAdministrators(
                    targetId,
                    connection,
                );

            assertSuperAdminContinuity(
                Number(remaining),
            );
        }
    }

    return Object.freeze({
        account,
        role,
        scope,
        operation,
        expiresAt: normalizedExpiry,
    });
}

/**
 * Verify that an administrator holds an exact
 * permission before delegating administrator access.
 */
export function assertExactAdministratorDelegation(
    context,
    permission,
) {
    assertAccessControlContext(context);

    const normalized =
        normalizePermissionRecord(permission);

    if (
        normalized.permissionScope !== ROLE_SCOPE.ADMIN
        || context.targetScope !== ROLE_SCOPE.ADMIN
        || !hasExactPermission(
            context.effectivePermissions,
            normalized,
        )
    ) {
        throw new AuthorizationError();
    }

    return assertSecurityPermissionDelegation(
        context,
        permission,
    );
}
