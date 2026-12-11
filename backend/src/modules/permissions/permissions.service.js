import {
    ROLE_SCOPE,
    assertRoleScope,
    assertRoleVersion,
    assertAdministratorActor,
} from '../roles/roles.policy.js';

import {
    findRoleByPublicId,
    lockRoleByPublicId,
    incrementRolePermissionVersion,
} from '../roles/roles.repository.js';

import {
    hasExactPermission,
    assertPermissionCapacity,
    assertPermissionAccessScope,
    PERMISSION_ASSIGNMENT_CHANGE,
} from './permissions.policy.js';

import {
    listEffectivePermissions,
    listManagedPermissions,
    countManagedPermissions,
    findPermissionByPublicId,
    lockPermissionByPublicId,
    listRolePermissions,
    countRolePermissions,
    lockRolePermission,
    insertRolePermission,
    deleteRolePermission,
    insertRolePermissionHistory,
    listRolePermissionHistory,
    countRolePermissionHistory,
} from './permissions.repository.js';

import {
    withAccessControlMutation,
    getAccessControlConnection,
    assertAccessControlMutationAuthorized,
} from '../roles/access-control.transaction.js';

import {
    assertRolePermissionMutationSafety,
} from '../roles/access-control.escalation.js';

import {
    ACCESS_CONTROL_AUDIT_OPERATION,
    recordAccessControlAudit,
} from '../roles/access-control.audit.js';

import {
    normalizePagination,
    createPaginatedResult,
} from '../../utils/pagination.utils.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    BusinessRuleError,
} from '../../errors/business.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    ConflictError,
    ConcurrentModificationError,
} from '../../errors/conflict.error.js';

/**
 * Shared permission management for administrator
 * and customer role scopes.
 *
 * The permission catalogue is system-managed.
 * This service manages role-permission relationships.
 */

export const PERMISSION_SERVICE_POLICY = Object.freeze({
    allowAdministratorScope: true,
    allowCustomerScope: true,
    allowCustomerSelfManagement: false,
    allowPermissionCatalogueMutation: false,
    allowSystemRoleMutation: false,
    allowCrossScopeAssignments: false,
    allowDuplicateAssignments: false,
    requireFreshCredentials: true,
    requireRoleVersion: true,
    requireAssignmentHistory: true,
    requireTransactionalAudit: true,
    maximumPageSize: 100,
});

const publicIdPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function normalizePublicId(value) {
    if (
        typeof value !== 'string'
        || !publicIdPattern.test(value)
    ) {
        throw new BusinessRuleError();
    }

    return value.toLowerCase();
}

function databaseBoolean(value) {
    return value === true
        || value === 1
        || value === '1';
}

function normalizeFilter(value) {
    if (value == null) {
        return null;
    }

    if (
        typeof value !== 'string'
        || !/^[a-z][a-z0-9-]{0,99}$/.test(value)
    ) {
        throw new BusinessRuleError();
    }

    return value;
}

function normalizePermissionPagination(query = {}) {
    const pagination = normalizePagination(query);

    if (
        pagination.limit
        > PERMISSION_SERVICE_POLICY.maximumPageSize
    ) {
        throw new BusinessRuleError();
    }

    return pagination;
}

function serializePermission(permission) {
    if (!permission) {
        throw new NotFoundError();
    }

    return {
        publicId: permission.public_id,
        scope: permission.permission_scope,
        code: permission.code,
        resource: permission.resource,
        action: permission.action,
        accessScope: permission.access_scope,
        name: permission.name,
        description: permission.description ?? null,
        isSystem: databaseBoolean(permission.is_system),
        isActive: databaseBoolean(permission.is_active),
    };
}

function serializeRolePermission(permission) {
    return {
        ...serializePermission(permission),
        grantedAt: permission.granted_at ?? null,
        grantedByPublicId:
            permission.granted_by_public_id ?? null,
    };
}

function serializePermissionHistory(row) {
    return {
        publicId: row.public_id,
        scope: row.assignment_scope,
        roleCode: row.role_code,
        permissionCode: row.permission_code,
        changeType: row.change_type,
        reason: row.reason,
        performedByPublicId:
            row.performed_by_public_id ?? null,
        requestId: row.request_id ?? null,
        createdAt: row.created_at,
    };
}

function accountResource(scope) {
    assertRoleScope(scope);

    return scope === ROLE_SCOPE.ADMIN
        ? 'administrators'
        : 'clients';
}

/**
 * The authentication middleware must establish a
 * fully authenticated administrator session.
 *
 * Effective read permissions are refreshed here.
 */

async function assertPermissionReadAuthority(
    auth,
    scope,
    { requireRoleRead = false } = {},
) {
    assertAdministratorActor(auth);
    assertRoleScope(scope);

    if (
        auth.mustChangePassword !== false
        || (
            auth.mfaRequired === true
            && auth.mfaVerified !== true
        )
    ) {
        throw new AuthorizationError();
    }

    const permissions = await listEffectivePermissions(
        ROLE_SCOPE.ADMIN,
        auth.actorId,
    );

    if (!hasExactPermission(permissions, {
        resource: 'permissions',
        action: 'read',
        accessScope: 'all',
    })) {
        throw new AuthorizationError();
    }

    if (
        requireRoleRead
        && !hasExactPermission(permissions, {
            resource: 'roles',
            action: 'read',
            accessScope: 'all',
        })
    ) {
        throw new AuthorizationError();
    }
}

async function requireExistingRole(
    scope,
    publicId,
    executor,
) {
    const role = await findRoleByPublicId(
        assertRoleScope(scope),
        normalizePublicId(publicId),
        executor,
    );

    if (!role) {
        throw new NotFoundError();
    }

    return role;
}

function assertMutationResult(result) {
    if (!result || result.affectedRows !== 1) {
        throw new ConcurrentModificationError();
    }
}

function assertExpectedVersion(role, rowVersion) {
    const expected = assertRoleVersion(rowVersion);
    const actual = assertRoleVersion(role.row_version);

    if (actual !== expected) {
        throw new ConcurrentModificationError();
    }
}

/**
 * List the system-managed permission catalogue.
 */

export async function listPermissionsForManagement({
    auth,
    scope,
    resource = null,
    action = null,
    accessScope = null,
    includeInactive = false,
    page = 1,
    limit = 25,
}) {
    await assertPermissionReadAuthority(auth, scope);

    if (typeof includeInactive !== 'boolean') {
        throw new BusinessRuleError();
    }

    if (accessScope !== null) {
        assertPermissionAccessScope(scope, accessScope);
    }

    const pagination = normalizePermissionPagination({
        page,
        limit,
    });

    const filters = {
        scope,
        resource: normalizeFilter(resource),
        action: normalizeFilter(action),
        accessScope,
        includeInactive,
    };

    const [rows, total] = await Promise.all([
        listManagedPermissions({
            ...filters,
            limit: pagination.limit,
            offset: pagination.offset,
        }),
        countManagedPermissions(filters),
    ]);

    return createPaginatedResult(
        rows.map(serializePermission),
        total,
        pagination,
    );
}

/**
 * Retrieve one permission by its public identifier.
 */

export async function getManagedPermission({
    auth,
    scope,
    publicId,
}) {
    await assertPermissionReadAuthority(auth, scope);

    const permission = await findPermissionByPublicId(
        scope,
        normalizePublicId(publicId),
    );

    return serializePermission(permission);
}

/**
 * Retrieve all assigned permissions for a role.
 *
 * Inactive permissions remain visible for
 * administrative inspection and reconciliation.
 */

export async function getManagedRolePermissions({
    auth,
    scope,
    rolePublicId,
}) {
    await assertPermissionReadAuthority(
        auth,
        scope,
        { requireRoleRead: true },
    );

    const role = await requireExistingRole(
        scope,
        rolePublicId,
    );

    const permissions = await listRolePermissions(
        scope,
        role.id,
    );

    return {
        rolePublicId: role.public_id,
        scope,
        rowVersion: assertRoleVersion(role.row_version),
        items: permissions.map(serializeRolePermission),
        total: permissions.length,
    };
}

/**
 * Shared transactional grant and revocation operation.
 *
 * Lock order:
 * access-control sentinel, acting administrator,
 * acting session, target role, target permission,
 * role-permission relationship.
 */

async function mutateRolePermission({
    auth,
    scope,
    rolePublicId,
    permissionPublicId,
    rowVersion,
    reason,
    currentPassword,
    code,
    requestId = null,
}, operation) {
    assertRoleScope(scope);

    const normalizedRoleId =
        normalizePublicId(rolePublicId);

    const normalizedPermissionId =
        normalizePublicId(permissionPublicId);

    assertRoleVersion(rowVersion);

    if (!['grant', 'revoke'].includes(operation)) {
        throw new BusinessRuleError();
    }

    return withAccessControlMutation({
        auth,
        targetScope: scope,
        reason,
        currentPassword,
        code,
        requestId,
        requiredPermissions: [
            {
                resource: 'roles',
                action: 'manage',
            },
            {
                resource: 'permissions',
                action: 'manage',
            },
            {
                resource: accountResource(scope),
                action: 'update',
            },
        ],
    }, async (context) => {
        assertAccessControlMutationAuthorized(context);

        const connection =
            getAccessControlConnection(context);

        const role = await lockRoleByPublicId(
            context.targetScope,
            normalizedRoleId,
            connection,
        );

        if (!role) {
            throw new NotFoundError();
        }

        assertExpectedVersion(role, rowVersion);

        if (role.archived_at != null) {
            throw new ConflictError();
        }

        const permission = await lockPermissionByPublicId(
            context.targetScope,
            normalizedPermissionId,
            connection,
        );

        if (!permission) {
            throw new NotFoundError();
        }

        const authorized =
            await assertRolePermissionMutationSafety(
                context,
                {
                    roleId: role.id,
                    permissionId: permission.id,
                    operation,
                },
            );

        assertExpectedVersion(
            authorized.role,
            rowVersion,
        );

        const existing = await lockRolePermission(
            context.targetScope,
            authorized.role.id,
            authorized.permission.id,
            connection,
        );

        let result;
        let historyChange;
        let auditOperation;

        if (operation === 'grant') {
            if (existing) {
                throw new ConflictError();
            }

            const currentCount =
                await countRolePermissions(
                    context.targetScope,
                    authorized.role.id,
                    connection,
                );

            assertPermissionCapacity(currentCount + 1);

            result = await insertRolePermission({
                scope: context.targetScope,
                roleId: authorized.role.id,
                permissionId: authorized.permission.id,
                administratorId: context.auth.actorId,
            }, connection);

            historyChange =
                PERMISSION_ASSIGNMENT_CHANGE.GRANTED;

            auditOperation =
                ACCESS_CONTROL_AUDIT_OPERATION
                    .ROLE_PERMISSION_GRANTED;
        } else {
            if (!existing) {
                throw new NotFoundError();
            }

            result = await deleteRolePermission({
                scope: context.targetScope,
                roleId: authorized.role.id,
                permissionId: authorized.permission.id,
            }, connection);

            historyChange =
                PERMISSION_ASSIGNMENT_CHANGE.REVOKED;

            auditOperation =
                ACCESS_CONTROL_AUDIT_OPERATION
                    .ROLE_PERMISSION_REVOKED;
        }

        assertMutationResult(result);

        const versionResult =
            await incrementRolePermissionVersion({
                scope: context.targetScope,
                roleId: authorized.role.id,
                rowVersion,
                administratorId: context.auth.actorId,
            }, connection);

        assertMutationResult(versionResult);

        await insertRolePermissionHistory({
            scope: context.targetScope,
            roleId: authorized.role.id,
            permissionId: authorized.permission.id,
            roleCode: authorized.role.code,
            permissionCode: authorized.permission.code,
            changeType: historyChange,
            administratorId: context.auth.actorId,
            reason: context.reason,
            requestId: context.requestId,
        }, connection);

        await recordAccessControlAudit(context, {
            operation: auditOperation,
            resourceId: authorized.role.public_id,
            affectedCount: 1,
            changedFieldCount: 1,
        });

        const updatedRole = await requireExistingRole(
            context.targetScope,
            normalizedRoleId,
            connection,
        );

        const updatedPermissions =
            await listRolePermissions(
                context.targetScope,
                updatedRole.id,
                connection,
            );

        return {
            rolePublicId: updatedRole.public_id,
            scope: context.targetScope,
            rowVersion:
                assertRoleVersion(updatedRole.row_version),
            operation,
            permission:
                serializePermission(authorized.permission),
            items:
                updatedPermissions.map(serializeRolePermission),
            total: updatedPermissions.length,
        };
    });
}

/**
 * Grant one existing permission to a custom role.
 */

export function grantManagedRolePermission(options) {
    return mutateRolePermission(options, 'grant');
}

/**
 * Revoke one existing permission from a custom role.
 */

export function revokeManagedRolePermission(options) {
    return mutateRolePermission(options, 'revoke');
}

/**
 * Retrieve immutable permission assignment history.
 */

export async function getManagedRolePermissionHistory({
    auth,
    scope,
    rolePublicId,
    page = 1,
    limit = 25,
}) {
    await assertPermissionReadAuthority(
        auth,
        scope,
        { requireRoleRead: true },
    );

    const pagination = normalizePermissionPagination({
        page,
        limit,
    });

    const role = await requireExistingRole(
        scope,
        rolePublicId,
    );

    const filters = {
        scope,
        roleId: role.id,
    };

    const [rows, total] = await Promise.all([
        listRolePermissionHistory({
            ...filters,
            limit: pagination.limit,
            offset: pagination.offset,
        }),
        countRolePermissionHistory(filters),
    ]);

    return createPaginatedResult(
        rows.map(serializePermissionHistory),
        total,
        pagination,
    );
}
