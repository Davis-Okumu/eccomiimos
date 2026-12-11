import { randomUUID } from 'node:crypto';

import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    ROLE_POLICY,
    assertRoleScope,
    assertDatabaseIdentity,
    assertRoleCode,
    assertMutationReason,
    assertMutableRole,
} from '../roles/roles.policy.js';

import {
    PERMISSION_ASSIGNMENT_CHANGE,
    PERMISSION_ACCESS_SCOPE,
    assertPermissionAccessScope,
    assertPermissionResourceAction,
    assertRolePermissionCompatibility,
} from './permissions.policy.js';

import {
    lockRoleById,
} from '../roles/roles.repository.js';

import { queryRows } from '../../database/index.js';

import {
    getIdentityTables,
} from '../auth/auth.repository.js';

export function listEffectivePermissions(
    actorType,
    accountId,
    executor,
) {
    const { roles, owner } = getIdentityTables(actorType);

    return queryRows(
        `SELECT DISTINCT
            p.code,
            p.resource,
            p.action,
            p.access_scope AS accessScope
         FROM ${roles} ar
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         INNER JOIN role_permissions rp
            ON rp.role_id = r.id
            AND rp.assignment_scope = r.role_scope
         INNER JOIN permissions p
            ON p.id = rp.permission_id
            AND p.permission_scope = rp.assignment_scope
         WHERE ar.${owner} = ?
            AND ar.assignment_scope = ?
            AND r.is_active = 1
            AND r.archived_at IS NULL
            AND p.is_active = 1
            AND (
                ar.expires_at IS NULL
                OR ar.expires_at > UTC_TIMESTAMP(6)
            )`,
        [accountId, actorType],
        executor,
    );
}

export function listPermissionCatalogue(executor) {
    return queryRows(
        `SELECT public_id, permission_scope, code,
                resource, action, access_scope,
                name, description, is_system, is_active
         FROM permissions
         ORDER BY permission_scope, resource, action, access_scope`,
        [],
        executor,
    );
}

/**
 * Permission management persistence.
 *
 * Supports administrator and customer permission scopes.
 *
 * Mutation services must:
 *
 * 1. Acquire lockAccessControl().
 * 2. Recheck the authenticated administrator.
 * 3. Resolve current effective permissions.
 * 4. Validate delegation authority.
 * 5. Lock the target role and permission records.
 * 6. Apply the permission change.
 * 7. Record permission history and audit events.
 * 8. Increment the role version.
 *
 * All mutation operations must share one transaction.
 */

const PERMISSION_COLUMNS = `
    p.id,
    p.public_id,
    p.permission_scope,
    p.code,
    p.resource,
    p.action,
    p.access_scope,
    p.name,
    p.description,
    p.is_system,
    p.is_active,
    p.created_at,
    p.updated_at
`;

function requirePermissionTransaction(connection) {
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

function validatePermissionPage(limit, offset) {
    if (
        !Number.isSafeInteger(limit)
        || limit < 1
        || limit > ROLE_POLICY.maximumPageSize
        || !Number.isSafeInteger(offset)
        || offset < 0
    ) {
        throw new RangeError(
            'Invalid permission pagination.',
        );
    }
}

function normalizePermissionPublicId(value) {
    if (
        typeof value !== 'string'
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ) {
        throw new TypeError(
            'Invalid permission public identifier.',
        );
    }

    return value.toLowerCase();
}

function normalizePermissionRequestId(value) {
    return value == null
        ? null
        : normalizePermissionPublicId(value);
}

function validatePermissionCode(code) {
    if (
        typeof code !== 'string'
        || code.length < 1
        || code.length > 100
        || !/^[a-z0-9][a-z0-9._:-]*$/.test(code)
    ) {
        throw new TypeError(
            'Invalid permission code.',
        );
    }

    return code;
}

function normalizeCatalogueFilters({
    scope,
    resource = null,
    action = null,
    accessScope = null,
    includeInactive = false,
}) {
    assertRoleScope(scope);

    for (const value of [resource, action]) {
        if (
            value !== null
            && (
                typeof value !== 'string'
                || !/^[a-z][a-z0-9-]{0,99}$/.test(value)
            )
        ) {
            throw new TypeError(
                'Invalid permission catalogue filter.',
            );
        }
    }

    if (resource !== null && action !== null) {
        assertPermissionResourceAction(
            scope,
            resource,
            action,
        );
    }

    if (accessScope !== null) {
        assertPermissionAccessScope(
            scope,
            accessScope,
        );
    }

    if (typeof includeInactive !== 'boolean') {
        throw new TypeError(
            'Invalid permission activity filter.',
        );
    }

    const clauses = [
        'p.permission_scope = ?',
    ];

    const parameters = [scope];

    if (resource !== null) {
        clauses.push('p.resource = ?');
        parameters.push(resource);
    }

    if (action !== null) {
        clauses.push('p.action = ?');
        parameters.push(action);
    }

    if (accessScope !== null) {
        clauses.push('p.access_scope = ?');
        parameters.push(accessScope);
    }

    if (!includeInactive) {
        clauses.push('p.is_active = 1');
    }

    return {
        where: clauses.join(' AND '),
        parameters,
    };
}

/**
 * Retrieve a filtered, paginated permission catalogue.
 */
export function listManagedPermissions(
    {
        limit = 25,
        offset = 0,
        ...filters
    },
    executor,
) {
    validatePermissionPage(limit, offset);

    const {
        where,
        parameters,
    } = normalizeCatalogueFilters(filters);

    return queryRows(
        `SELECT ${PERMISSION_COLUMNS}
         FROM permissions p
         WHERE ${where}
         ORDER BY
            p.resource ASC,
            p.action ASC,
            p.access_scope ASC,
            p.id ASC
         LIMIT ? OFFSET ?`,
        [...parameters, limit, offset],
        executor,
    );
}

/**
 * Count permissions matching the catalogue filters.
 */
export async function countManagedPermissions(
    filters,
    executor,
) {
    const {
        where,
        parameters,
    } = normalizeCatalogueFilters(filters);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM permissions p
         WHERE ${where}`,
        parameters,
        executor,
    );

    return Number(row.total);
}

/**
 * Retrieve one permission within its authoritative scope.
 */
export function findPermissionByPublicId(
    scope,
    publicId,
    executor,
) {
    assertRoleScope(scope);

    return queryOne(
        `SELECT ${PERMISSION_COLUMNS}
         FROM permissions p
         WHERE p.permission_scope = ?
           AND p.public_id = ?`,
        [
            scope,
            normalizePermissionPublicId(publicId),
        ],
        executor,
    );
}

/**
 * Lock a permission by public identifier.
 */
export function lockPermissionByPublicId(
    scope,
    publicId,
    connection,
) {
    assertRoleScope(scope);
    requirePermissionTransaction(connection);

    return queryOne(
        `SELECT ${PERMISSION_COLUMNS}
         FROM permissions p
         WHERE p.permission_scope = ?
           AND p.public_id = ?
         FOR UPDATE`,
        [
            scope,
            normalizePermissionPublicId(publicId),
        ],
        connection,
    );
}

/**
 * Lock a permission by internal database identifier.
 */
export function lockPermissionById(
    scope,
    permissionId,
    connection,
) {
    assertRoleScope(scope);
    requirePermissionTransaction(connection);

    return queryOne(
        `SELECT ${PERMISSION_COLUMNS}
         FROM permissions p
         WHERE p.permission_scope = ?
           AND p.id = ?
         FOR UPDATE`,
        [
            scope,
            assertDatabaseIdentity(permissionId),
        ],
        connection,
    );
}

/**
 * Retrieve all permissions assigned to a role.
 *
 * Inactive permissions remain visible for reconciliation.
 */
export function listRolePermissions(
    scope,
    roleId,
    executor,
) {
    assertRoleScope(scope);

    return queryRows(
        `SELECT ${PERMISSION_COLUMNS},
                rp.id AS assignment_id,
                rp.granted_at,
                a.public_id AS granted_by_public_id
         FROM role_permissions rp
         INNER JOIN permissions p
            ON p.id = rp.permission_id
            AND p.permission_scope = rp.assignment_scope
         LEFT JOIN administrators a
            ON a.id = rp.granted_by_admin_id
         WHERE rp.role_id = ?
           AND rp.assignment_scope = ?
         ORDER BY
            p.resource ASC,
            p.action ASC,
            p.access_scope ASC,
            p.id ASC`,
        [
            assertDatabaseIdentity(roleId),
            scope,
        ],
        executor,
    );
}

/**
 * Count all assignments, including inactive permissions.
 */
export async function countRolePermissions(
    scope,
    roleId,
    executor,
) {
    assertRoleScope(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM role_permissions
         WHERE role_id = ?
           AND assignment_scope = ?`,
        [
            assertDatabaseIdentity(roleId),
            scope,
        ],
        executor,
    );

    return Number(row.total);
}

/**
 * Lock a particular role permission assignment.
 */
export function lockRolePermission(
    scope,
    roleId,
    permissionId,
    connection,
) {
    assertRoleScope(scope);
    requirePermissionTransaction(connection);

    return queryOne(
        `SELECT id,
                role_id,
                permission_id,
                assignment_scope,
                granted_by_admin_id,
                granted_at
         FROM role_permissions
         WHERE role_id = ?
           AND permission_id = ?
           AND assignment_scope = ?
         FOR UPDATE`,
        [
            assertDatabaseIdentity(roleId),
            assertDatabaseIdentity(permissionId),
            scope,
        ],
        connection,
    );
}

/**
 * Grant an active permission to a mutable role.
 *
 * The calling service must establish delegation authority
 * and validate the resulting permission count.
 */
export async function insertRolePermission(
    {
        scope,
        roleId,
        permissionId,
        administratorId,
    },
    connection,
) {
    assertRoleScope(scope);
    requirePermissionTransaction(connection);

    const normalizedRoleId =
        assertDatabaseIdentity(roleId);

    const normalizedPermissionId =
        assertDatabaseIdentity(permissionId);

    const actorId =
        assertDatabaseIdentity(administratorId);

    const role = await lockRoleById(
        scope,
        normalizedRoleId,
        connection,
    );

    const permission = await lockPermissionById(
        scope,
        normalizedPermissionId,
        connection,
    );

    if (!role || !permission) {
        throw new Error(
            'Role or permission is unavailable.',
        );
    }

    assertRolePermissionCompatibility(
        role,
        permission,
    );

    if (
        role.archived_at !== null
        || ![1, '1', true].includes(role.is_active)
    ) {
        throw new Error(
            'Permission cannot be granted to an unavailable role.',
        );
    }

    return executeMutation(
        `INSERT INTO role_permissions (
            role_id,
            permission_id,
            assignment_scope,
            granted_by_admin_id
         )
         SELECT r.id,
                p.id,
                r.role_scope,
                ?
         FROM roles r
         INNER JOIN permissions p
            ON p.permission_scope = r.role_scope
         WHERE r.id = ?
           AND p.id = ?
           AND r.role_scope = ?
           AND r.is_system = 0
           AND r.is_active = 1
           AND r.archived_at IS NULL
           AND p.is_active = 1
           AND (
               p.permission_scope <> 'client'
               OR p.access_scope = ?
           )`,
        [
            actorId,
            normalizedRoleId,
            normalizedPermissionId,
            scope,
            PERMISSION_ACCESS_SCOPE.OWN,
        ],
        connection,
    );
}

/**
 * Revoke a permission from a mutable role.
 *
 * Inactive permissions can be revoked.
 * Archived roles are protected from permission changes.
 */
export async function deleteRolePermission(
    {
        scope,
        roleId,
        permissionId,
    },
    connection,
) {
    assertRoleScope(scope);
    requirePermissionTransaction(connection);

    const normalizedRoleId =
        assertDatabaseIdentity(roleId);

    const normalizedPermissionId =
        assertDatabaseIdentity(permissionId);

    const role = await lockRoleById(
        scope,
        normalizedRoleId,
        connection,
    );

    if (!role) {
        throw new Error(
            'Role is unavailable.',
        );
    }

    assertMutableRole(role);

    if (role.archived_at !== null) {
        throw new Error(
            'Archived role permissions cannot be changed.',
        );
    }

    return executeMutation(
        `DELETE rp
         FROM role_permissions rp
         INNER JOIN roles r
            ON r.id = rp.role_id
            AND r.role_scope = rp.assignment_scope
         WHERE rp.role_id = ?
           AND rp.permission_id = ?
           AND rp.assignment_scope = ?
           AND r.is_system = 0
           AND r.archived_at IS NULL`,
        [
            normalizedRoleId,
            normalizedPermissionId,
            scope,
        ],
        connection,
    );
}

/**
 * Append a permission grant or revocation history event.
 *
 * History must be written in the same transaction as
 * the corresponding role permission mutation.
 */
export async function insertRolePermissionHistory(
    {
        scope,
        roleId,
        permissionId,
        roleCode,
        permissionCode,
        changeType,
        administratorId,
        reason,
        requestId = null,
    },
    connection,
) {
    assertRoleScope(scope);
    requirePermissionTransaction(connection);

    assertRoleCode(roleCode);
    validatePermissionCode(permissionCode);

    const normalizedReason =
        assertMutationReason(reason);

    if (
        !Object.values(
            PERMISSION_ASSIGNMENT_CHANGE,
        ).includes(changeType)
    ) {
        throw new TypeError(
            'Invalid permission history change type.',
        );
    }

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO role_permission_history (
            public_id,
            assignment_scope,
            role_id,
            permission_id,
            role_code,
            permission_code,
            change_type,
            performed_by_admin_id,
            reason,
            request_id
         )
         SELECT ?,
                r.role_scope,
                r.id,
                p.id,
                r.code,
                p.code,
                ?,
                ?,
                ?,
                ?
         FROM roles r
         INNER JOIN permissions p
            ON p.permission_scope = r.role_scope
         WHERE r.id = ?
           AND p.id = ?
           AND r.role_scope = ?
           AND r.code = ?
           AND p.code = ?`,
        [
            publicId,
            changeType,
            assertDatabaseIdentity(administratorId),
            normalizedReason,
            normalizePermissionRequestId(requestId),
            assertDatabaseIdentity(roleId),
            assertDatabaseIdentity(permissionId),
            scope,
            roleCode,
            permissionCode,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Permission history was not recorded.',
        );
    }

    return {
        publicId,
        affectedRows: result.affectedRows,
    };
}

/**
 * Retrieve immutable permission history for a role.
 */
export function listRolePermissionHistory(
    {
        scope,
        roleId,
        limit = 25,
        offset = 0,
    },
    executor,
) {
    assertRoleScope(scope);
    validatePermissionPage(limit, offset);

    return queryRows(
        `SELECT h.public_id,
                h.assignment_scope,
                h.role_code,
                h.permission_code,
                h.change_type,
                h.reason,
                h.request_id,
                h.created_at,
                r.public_id AS role_public_id,
                p.public_id AS permission_public_id,
                a.public_id AS performed_by_public_id
         FROM role_permission_history h
         LEFT JOIN roles r
            ON r.id = h.role_id
            AND r.role_scope = h.assignment_scope
         LEFT JOIN permissions p
            ON p.id = h.permission_id
            AND p.permission_scope = h.assignment_scope
         LEFT JOIN administrators a
            ON a.id = h.performed_by_admin_id
         WHERE h.assignment_scope = ?
           AND h.role_id = ?
         ORDER BY h.created_at DESC, h.id DESC
         LIMIT ? OFFSET ?`,
        [
            scope,
            assertDatabaseIdentity(roleId),
            limit,
            offset,
        ],
        executor,
    );
}

/**
 * Count permission history events for a role.
 */
export async function countRolePermissionHistory(
    {
        scope,
        roleId,
    },
    executor,
) {
    assertRoleScope(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM role_permission_history
         WHERE assignment_scope = ?
           AND role_id = ?`,
        [
            scope,
            assertDatabaseIdentity(roleId),
        ],
        executor,
    );

    return Number(row.total);
}
