import {
    ROLE_ASSIGNMENT_CHANGE,
    assertRoleCode,
    assertMutationReason,
} from './roles.policy.js';

import { randomUUID } from 'node:crypto';

import {
    executeMutation,
} from '../../database/index.js';

import {
    ROLE_CODES,
} from '../../constants/roles.constants.js';

import {
    ROLE_POLICY,
    assertRoleScope,
    assertDatabaseIdentity,
    assertRoleVersion,
    assertCustomRoleCode,
} from './roles.policy.js';

import { queryRows, queryOne } from '../../database/index.js';

import {
    getIdentityTables,
} from '../auth/auth.repository.js';

export function listRoles(scope, executor) {
    getIdentityTables(scope);

    return queryRows(
        `SELECT public_id, role_scope, code, name,
                description, is_system, is_active, row_version
         FROM roles
         WHERE role_scope = ?
           AND archived_at IS NULL
         ORDER BY name`,
        [scope],
        executor,
    );
}

export function findRoleByCode(scope, code, executor) {
    getIdentityTables(scope);

    return queryOne(
        `SELECT id, public_id, role_scope, code,
                is_system, is_active, archived_at
         FROM roles
         WHERE role_scope = ? AND code = ?`,
        [scope, code],
        executor,
    );
}

export function listAccountRoles(actorType, accountId, executor) {
    const { roles, owner } = getIdentityTables(actorType);

    return queryRows(
        `SELECT r.public_id, r.code, r.name,
                ar.assigned_at, ar.expires_at
         FROM ${roles} ar
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE ar.${owner} = ?
           AND ar.assignment_scope = ?
           AND r.is_active = 1
           AND r.archived_at IS NULL
           AND (
               ar.expires_at IS NULL
               OR ar.expires_at > UTC_TIMESTAMP(6)
           )
         ORDER BY r.name`,
        [accountId, actorType],
        executor,
    );
}

/**
 * Management repository.
 *
 * These functions are internal persistence operations.
 * Mutation services must establish authorization,
 * acquire the shared access-control lock, validate
 * business rules, and record history and audit events.
 */

const ROLE_COLUMNS = `
    id,
    public_id,
    role_scope,
    code,
    name,
    description,
    is_system,
    is_active,
    created_by_admin_id,
    updated_by_admin_id,
    archived_at,
    row_version,
    created_at,
    updated_at
`;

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

function validatePage(limit, offset) {
    if (
        !Number.isSafeInteger(limit)
        || limit < 1
        || limit > ROLE_POLICY.maximumPageSize
        || !Number.isSafeInteger(offset)
        || offset < 0
    ) {
        throw new RangeError('Invalid pagination.');
    }
}

function normalizeExpiry(expiresAt) {
    if (expiresAt == null) {
        return null;
    }

    if (
        !(expiresAt instanceof Date)
        || !Number.isFinite(expiresAt.getTime())
    ) {
        throw new TypeError('Invalid assignment expiry.');
    }

    return expiresAt;
}

/**
 * All access-control mutation services must acquire
 * this lock before locking individual accounts or roles.
 *
 * The seeded super_admin role acts as the shared
 * serialization row. Missing seed data fails closed.
 */
export async function lockAccessControl(connection) {
    requireTransaction(connection);

    const row = await queryOne(
        `SELECT id
         FROM roles
         WHERE role_scope = 'admin'
           AND code = ?
           AND is_system = 1
           AND is_active = 1
           AND archived_at IS NULL
         FOR UPDATE`,
        [ROLE_CODES.SUPER_ADMIN],
        connection,
    );

    if (!row) {
        throw new Error(
            'Access-control serialization row unavailable.',
        );
    }

    return row;
}

export function listManagedRoles(
    {
        scope,
        includeArchived = false,
        limit = 25,
        offset = 0,
    },
    executor,
) {
    assertRoleScope(scope);
    validatePage(limit, offset);

    return queryRows(
        `SELECT ${ROLE_COLUMNS}
         FROM roles
         WHERE role_scope = ?
           AND (? = 1 OR archived_at IS NULL)
         ORDER BY name ASC, id ASC
         LIMIT ? OFFSET ?`,
        [
            scope,
            includeArchived === true ? 1 : 0,
            limit,
            offset,
        ],
        executor,
    );
}

export async function countManagedRoles(
    {
        scope,
        includeArchived = false,
    },
    executor,
) {
    assertRoleScope(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM roles
         WHERE role_scope = ?
           AND (? = 1 OR archived_at IS NULL)`,
        [scope, includeArchived === true ? 1 : 0],
        executor,
    );

    return Number(row.total);
}

export function findRoleByPublicId(
    scope,
    publicId,
    executor,
) {
    assertRoleScope(scope);

    return queryOne(
        `SELECT ${ROLE_COLUMNS}
         FROM roles
         WHERE role_scope = ?
           AND public_id = ?`,
        [scope, publicId],
        executor,
    );
}

export function lockRoleByPublicId(
    scope,
    publicId,
    connection,
) {
    assertRoleScope(scope);
    requireTransaction(connection);

    return queryOne(
        `SELECT ${ROLE_COLUMNS}
         FROM roles
         WHERE role_scope = ?
           AND public_id = ?
         FOR UPDATE`,
        [scope, publicId],
        connection,
    );
}

export async function insertCustomRole(
    {
        scope,
        code,
        name,
        description = null,
        administratorId,
    },
    connection,
) {
    requireTransaction(connection);
    assertRoleScope(scope);
    assertCustomRoleCode(code);

    const actorId =
        assertDatabaseIdentity(administratorId);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO roles (
            public_id,
            role_scope,
            code,
            name,
            description,
            is_system,
            is_active,
            created_by_admin_id,
            updated_by_admin_id
         ) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        [
            publicId,
            scope,
            code,
            name,
            description,
            actorId,
            actorId,
        ],
        connection,
    );

    return {
        ...result,
        publicId,
    };
}

export function updateCustomRole(
    {
        roleId,
        scope,
        rowVersion,
        name,
        description = null,
        administratorId,
    },
    connection,
) {
    requireTransaction(connection);
    assertRoleScope(scope);

    return executeMutation(
        `UPDATE roles
         SET name = ?,
             description = ?,
             updated_by_admin_id = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND role_scope = ?
           AND row_version = ?
           AND is_system = 0
           AND archived_at IS NULL`,
        [
            name,
            description,
            assertDatabaseIdentity(administratorId),
            assertDatabaseIdentity(roleId),
            scope,
            assertRoleVersion(rowVersion),
        ],
        connection,
    );
}

export function archiveCustomRole(
    {
        roleId,
        scope,
        rowVersion,
        administratorId,
    },
    connection,
) {
    requireTransaction(connection);
    assertRoleScope(scope);

    return executeMutation(
        `UPDATE roles
         SET is_active = 0,
             archived_at = UTC_TIMESTAMP(6),
             updated_by_admin_id = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND role_scope = ?
           AND row_version = ?
           AND is_system = 0
           AND archived_at IS NULL`,
        [
            assertDatabaseIdentity(administratorId),
            assertDatabaseIdentity(roleId),
            scope,
            assertRoleVersion(rowVersion),
        ],
        connection,
    );
}

export function restoreCustomRole(
    {
        roleId,
        scope,
        rowVersion,
        administratorId,
    },
    connection,
) {
    requireTransaction(connection);
    assertRoleScope(scope);

    // Restoring does not automatically activate the role.
    return executeMutation(
        `UPDATE roles
         SET archived_at = NULL,
             is_active = 0,
             updated_by_admin_id = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND role_scope = ?
           AND row_version = ?
           AND is_system = 0
           AND archived_at IS NOT NULL`,
        [
            assertDatabaseIdentity(administratorId),
            assertDatabaseIdentity(roleId),
            scope,
            assertRoleVersion(rowVersion),
        ],
        connection,
    );
}

export function setCustomRoleActive(
    {
        roleId,
        scope,
        rowVersion,
        active,
        administratorId,
    },
    connection,
) {
    requireTransaction(connection);
    assertRoleScope(scope);

    if (typeof active !== 'boolean') {
        throw new TypeError('Invalid active state.');
    }

    return executeMutation(
        `UPDATE roles
         SET is_active = ?,
             updated_by_admin_id = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND role_scope = ?
           AND row_version = ?
           AND is_system = 0
           AND archived_at IS NULL`,
        [
            active ? 1 : 0,
            assertDatabaseIdentity(administratorId),
            assertDatabaseIdentity(roleId),
            scope,
            assertRoleVersion(rowVersion),
        ],
        connection,
    );
}

export function lockRoleAccount(
    scope,
    publicId,
    connection,
) {
    requireTransaction(connection);

    const { accounts } = getIdentityTables(scope);

    return queryOne(
        `SELECT id,
                public_id,
                status,
                archived_at,
                row_version
         FROM ${accounts}
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        connection,
    );
}

export function listEffectiveAccountRoles(
    scope,
    accountId,
    executor,
) {
    const { roles, owner } = getIdentityTables(scope);

    return queryRows(
        `SELECT r.id,
                r.public_id,
                r.role_scope,
                r.code,
                r.name,
                r.is_system,
                r.is_active,
                r.archived_at,
                ar.assigned_at,
                ar.expires_at
         FROM ${roles} ar
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE ar.${owner} = ?
           AND ar.assignment_scope = ?
           AND r.is_active = 1
           AND r.archived_at IS NULL
           AND (
               ar.expires_at IS NULL
               OR ar.expires_at > UTC_TIMESTAMP(6)
           )
         ORDER BY r.id`,
        [assertDatabaseIdentity(accountId), scope],
        executor,
    );
}

export function listRoleAssignments(
    scope,
    accountId,
    executor,
) {
    const { roles, owner } = getIdentityTables(scope);

    return queryRows(
        `SELECT ar.id,
                r.public_id AS role_public_id,
                r.code,
                r.name,
                r.is_active,
                r.archived_at,
                ar.assigned_at,
                ar.expires_at
         FROM ${roles} ar
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE ar.${owner} = ?
           AND ar.assignment_scope = ?
         ORDER BY ar.assigned_at DESC, ar.id DESC`,
        [assertDatabaseIdentity(accountId), scope],
        executor,
    );
}

export function lockRoleAssignment(
    scope,
    accountId,
    roleId,
    connection,
) {
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    return queryOne(
        `SELECT id,
                role_id,
                assignment_scope,
                assigned_at,
                expires_at
         FROM ${roles}
         WHERE ${owner} = ?
           AND role_id = ?
           AND assignment_scope = ?
         FOR UPDATE`,
        [
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            scope,
        ],
        connection,
    );
}

export async function countAccountRoleAssignments(
    scope,
    accountId,
    connection,
) {
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM ${roles}
         WHERE ${owner} = ?
           AND assignment_scope = ?`,
        [assertDatabaseIdentity(accountId), scope],
        connection,
    );

    return Number(row.total);
}

export function insertRoleAssignment(
    {
        scope,
        accountId,
        roleId,
        administratorId,
        expiresAt = null,
    },
    connection,
) {
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    return executeMutation(
        `INSERT INTO ${roles} (
            ${owner},
            role_id,
            assignment_scope,
            assigned_by_admin_id,
            expires_at
         ) VALUES (?, ?, ?, ?, ?)`,
        [
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            scope,
            assertDatabaseIdentity(administratorId),
            normalizeExpiry(expiresAt),
        ],
        connection,
    );
}

export function updateRoleAssignmentExpiry(
    {
        scope,
        accountId,
        roleId,
        expiresAt = null,
    },
    connection,
) {
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    return executeMutation(
        `UPDATE ${roles}
         SET expires_at = ?
         WHERE ${owner} = ?
           AND role_id = ?
           AND assignment_scope = ?`,
        [
            normalizeExpiry(expiresAt),
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            scope,
        ],
        connection,
    );
}

export function deleteRoleAssignment(
    {
        scope,
        accountId,
        roleId,
    },
    connection,
) {
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    return executeMutation(
        `DELETE FROM ${roles}
         WHERE ${owner} = ?
           AND role_id = ?
           AND assignment_scope = ?`,
        [
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            scope,
        ],
        connection,
    );
}

export async function countRoleAssignments(
    scope,
    roleId,
    connection,
) {
    requireTransaction(connection);

    const { roles } = getIdentityTables(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM ${roles}
         WHERE role_id = ?
           AND assignment_scope = ?`,
        [assertDatabaseIdentity(roleId), scope],
        connection,
    );

    return Number(row.total);
}

/**
 * Must be called after lockAccessControl().
 * Excludes the administrator whose effective
 * super-administrator assignment is being removed.
 */
export async function countRemainingSuperAdministrators(
    excludedAdministratorId,
    connection,
) {
    requireTransaction(connection);

    const row = await queryOne(
        `SELECT COUNT(DISTINCT a.id) AS total
         FROM administrators a
         INNER JOIN administrator_roles ar
            ON ar.administrator_id = a.id
            AND ar.assignment_scope = 'admin'
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE a.status = 'active'
           AND a.archived_at IS NULL
           AND a.id <> ?
           AND r.code = ?
           AND r.is_system = 1
           AND r.is_active = 1
           AND r.archived_at IS NULL
           AND ar.expires_at IS NULL`,
        [
            assertDatabaseIdentity(
                excludedAdministratorId,
            ),
            ROLE_CODES.SUPER_ADMIN,
        ],
        connection,
    );

    return Number(row.total);
}

/**
 * Role assignment history persistence.
 *
 * History records must be written using the same
 * transaction as the corresponding assignment mutation.
 *
 * Authorization and shared lock acquisition remain
 * responsibilities of the calling service.
 */

function normalizeHistoryRequestId(requestId) {
    if (requestId == null) {
        return null;
    }

    if (
        typeof requestId !== 'string'
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            requestId,
        )
    ) {
        throw new TypeError('Invalid request identifier.');
    }

    return requestId.toLowerCase();
}

function normalizeHistoryExpiry(value) {
    if (value == null) {
        return null;
    }

    if (value instanceof Date) {
        return normalizeExpiry(value);
    }

    // Preserve database DATETIME precision when recording
    // an existing assignment's previous expiry.
    if (
        typeof value === 'string'
        && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(
            value,
        )
    ) {
        return value;
    }

    throw new TypeError('Invalid history expiry.');
}

function assertAssignmentChange(changeType) {
    if (
        !Object.values(
            ROLE_ASSIGNMENT_CHANGE,
        ).includes(changeType)
    ) {
        throw new TypeError(
            'Invalid role assignment change.',
        );
    }

    return changeType;
}

function assertHistoryExpiryTransition(
    changeType,
    previousExpiry,
    newExpiry,
) {
    if (
        changeType === ROLE_ASSIGNMENT_CHANGE.ASSIGNED
        && previousExpiry !== null
    ) {
        throw new TypeError(
            'A new assignment cannot have a previous expiry.',
        );
    }

    if (
        changeType === ROLE_ASSIGNMENT_CHANGE.REVOKED
        && newExpiry !== null
    ) {
        throw new TypeError(
            'A revoked assignment cannot have a new expiry.',
        );
    }
}

/**
 * Append an immutable assignment history event.
 */
export async function insertRoleAssignmentHistory(
    {
        scope,
        accountId,
        roleId,
        roleCode,
        changeType,
        administratorId = null,
        previousExpiry = null,
        newExpiry = null,
        reason,
        requestId = null,
    },
    connection,
) {
    requireTransaction(connection);

    assertRoleScope(scope);
    assertRoleCode(roleCode);
    assertAssignmentChange(changeType);
    assertMutationReason(reason);

    const previous =
        normalizeHistoryExpiry(previousExpiry);

    const next =
        normalizeHistoryExpiry(newExpiry);

    assertHistoryExpiryTransition(
        changeType,
        previous,
        next,
    );

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO role_assignment_history (
            public_id,
            account_scope,
            account_id,
            role_id,
            role_code,
            change_type,
            performed_by_admin_id,
            previous_expiry,
            new_expiry,
            reason,
            request_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            publicId,
            scope,
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            roleCode,
            changeType,
            administratorId == null
                ? null
                : assertDatabaseIdentity(administratorId),
            previous,
            next,
            reason.trim(),
            normalizeHistoryRequestId(requestId),
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Role assignment history was not recorded.',
        );
    }

    return {
        publicId,
        affectedRows: result.affectedRows,
    };
}

/**
 * Retrieve assignment history for one account.
 *
 * Account ownership and management authorization
 * must be verified before invoking this repository.
 */
export function listAccountRoleAssignmentHistory(
    {
        scope,
        accountId,
        limit = 25,
        offset = 0,
    },
    executor,
) {
    assertRoleScope(scope);
    validatePage(limit, offset);

    return queryRows(
        `SELECT h.public_id,
                h.account_scope,
                h.role_code,
                h.change_type,
                h.previous_expiry,
                h.new_expiry,
                h.reason,
                h.request_id,
                h.created_at,
                r.public_id AS role_public_id,
                a.public_id AS performed_by_public_id
         FROM role_assignment_history h
         LEFT JOIN roles r
            ON r.id = h.role_id
            AND r.role_scope = h.account_scope
         LEFT JOIN administrators a
            ON a.id = h.performed_by_admin_id
         WHERE h.account_scope = ?
           AND h.account_id = ?
         ORDER BY h.created_at DESC, h.id DESC
         LIMIT ? OFFSET ?`,
        [
            scope,
            assertDatabaseIdentity(accountId),
            limit,
            offset,
        ],
        executor,
    );
}

export async function countAccountRoleAssignmentHistory(
    {
        scope,
        accountId,
    },
    executor,
) {
    assertRoleScope(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM role_assignment_history
         WHERE account_scope = ?
           AND account_id = ?`,
        [
            scope,
            assertDatabaseIdentity(accountId),
        ],
        executor,
    );

    return Number(row.total);
}

/**
 * Retrieve assignment history for a particular role.
 * Intended for authorized administration interfaces.
 */
export function listRoleAssignmentHistory(
    {
        scope,
        roleId,
        limit = 25,
        offset = 0,
    },
    executor,
) {
    assertRoleScope(scope);
    validatePage(limit, offset);

    const { accounts } = getIdentityTables(scope);

    return queryRows(
        `SELECT h.public_id,
                h.account_scope,
                h.role_code,
                h.change_type,
                h.previous_expiry,
                h.new_expiry,
                h.reason,
                h.request_id,
                h.created_at,
                target.public_id AS account_public_id,
                a.public_id AS performed_by_public_id
         FROM role_assignment_history h
         LEFT JOIN ${accounts} target
            ON target.id = h.account_id
         LEFT JOIN administrators a
            ON a.id = h.performed_by_admin_id
         WHERE h.account_scope = ?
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

export async function countRoleAssignmentHistory(
    {
        scope,
        roleId,
    },
    executor,
) {
    assertRoleScope(scope);

    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM role_assignment_history
         WHERE account_scope = ?
           AND role_id = ?`,
        [
            scope,
            assertDatabaseIdentity(roleId),
        ],
        executor,
    );

    return Number(row.total);
}

/**
 * Retrieve current assignment rows for a role.
 *
 * Includes expired assignments for administrative
 * reconciliation and explicit revocation.
 */
export function listRoleAssignedAccounts(
    {
        scope,
        roleId,
        limit = 25,
        offset = 0,
    },
    executor,
) {
    assertRoleScope(scope);
    validatePage(limit, offset);

    const {
        accounts,
        roles,
        owner,
    } = getIdentityTables(scope);

    return queryRows(
        `SELECT a.public_id AS account_public_id,
                a.first_name,
                a.last_name,
                a.status,
                ar.assigned_at,
                ar.expires_at,
                CASE
                    WHEN ar.expires_at IS NOT NULL
                     AND ar.expires_at <= UTC_TIMESTAMP(6)
                    THEN 1
                    ELSE 0
                END AS is_expired
         FROM ${roles} ar
         INNER JOIN ${accounts} a
            ON a.id = ar.${owner}
         WHERE ar.role_id = ?
           AND ar.assignment_scope = ?
         ORDER BY ar.assigned_at DESC, ar.id DESC
         LIMIT ? OFFSET ?`,
        [
            assertDatabaseIdentity(roleId),
            scope,
            limit,
            offset,
        ],
        executor,
    );
}

/**
 * Lock an account by its internal database identifier.
 * Used when rechecking the authenticated administrator
 * within an access-control mutation transaction.
 */
export function lockRoleAccountById(
    scope,
    accountId,
    connection,
) {
    assertRoleScope(scope);
    requireTransaction(connection);

    const { accounts } = getIdentityTables(scope);

    return queryOne(
        `SELECT id,
                public_id,
                status,
                archived_at,
                locked_until,
                row_version
         FROM ${accounts}
         WHERE id = ?
         FOR UPDATE`,
        [
            assertDatabaseIdentity(accountId),
        ],
        connection,
    );
}

/**
 * Lock a role by its internal database identifier.
 */
export function lockRoleById(
    scope,
    roleId,
    connection,
) {
    assertRoleScope(scope);
    requireTransaction(connection);

    return queryOne(
        `SELECT ${ROLE_COLUMNS}
         FROM roles
         WHERE id = ?
           AND role_scope = ?
         FOR UPDATE`,
        [
            assertDatabaseIdentity(roleId),
            scope,
        ],
        connection,
    );
}

/**
 * Return a bounded set of expired assignments.
 *
 * Read-only discovery for a future background job.
 * The worker must acquire the access-control lock,
 * recheck each assignment and record its revocation.
 */
export function listExpiredRoleAssignments(
    {
        scope,
        limit = 100,
    },
    executor,
) {
    assertRoleScope(scope);
    validatePage(limit, 0);

    const { roles, owner } = getIdentityTables(scope);

    return queryRows(
        `SELECT ar.id AS assignment_id,
                ar.${owner} AS account_id,
                ar.role_id,
                ar.assignment_scope,
                ar.assigned_at,
                ar.expires_at,
                r.code AS role_code
         FROM ${roles} ar
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE ar.assignment_scope = ?
           AND ar.expires_at IS NOT NULL
           AND ar.expires_at <= UTC_TIMESTAMP(6)
         ORDER BY ar.expires_at ASC, ar.id ASC
         LIMIT ?`,
        [
            scope,
            limit,
        ],
        executor,
    );
}

/**
 * Lock and recheck an expired assignment before
 * a background worker attempts to revoke it.
 */
export function lockExpiredRoleAssignment(
    {
        scope,
        assignmentId,
        accountId,
        roleId,
    },
    connection,
) {
    assertRoleScope(scope);
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    return queryOne(
        `SELECT id,
                role_id,
                assignment_scope,
                assigned_at,
                expires_at
         FROM ${roles}
         WHERE id = ?
           AND ${owner} = ?
           AND role_id = ?
           AND assignment_scope = ?
           AND expires_at IS NOT NULL
           AND expires_at <= UTC_TIMESTAMP(6)
         FOR UPDATE`,
        [
            assertDatabaseIdentity(assignmentId),
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            scope,
        ],
        connection,
    );
}

/**
 * Delete only the previously locked expired assignment.
 *
 * The caller must append a revocation history record
 * and audit event in the same transaction.
 */
export function deleteExpiredRoleAssignment(
    {
        scope,
        assignmentId,
        accountId,
        roleId,
    },
    connection,
) {
    assertRoleScope(scope);
    requireTransaction(connection);

    const { roles, owner } = getIdentityTables(scope);

    return executeMutation(
        `DELETE FROM ${roles}
         WHERE id = ?
           AND ${owner} = ?
           AND role_id = ?
           AND assignment_scope = ?
           AND expires_at IS NOT NULL
           AND expires_at <= UTC_TIMESTAMP(6)`,
        [
            assertDatabaseIdentity(assignmentId),
            assertDatabaseIdentity(accountId),
            assertDatabaseIdentity(roleId),
            scope,
        ],
        connection,
    );
}

/**
 * Increment the role version after a permission change.
 *
 * Permission management services must call this
 * operation inside their mutation transaction.
 */
export function incrementRolePermissionVersion(
    {
        scope,
        roleId,
        rowVersion,
        administratorId,
    },
    connection,
) {
    assertRoleScope(scope);
    requireTransaction(connection);

    return executeMutation(
        `UPDATE roles
         SET row_version = row_version + 1,
             updated_by_admin_id = ?
         WHERE id = ?
           AND role_scope = ?
           AND row_version = ?
           AND is_system = 0
           AND archived_at IS NULL`,
        [
            assertDatabaseIdentity(administratorId),
            assertDatabaseIdentity(roleId),
            scope,
            assertRoleVersion(rowVersion),
        ],
        connection,
    );
}

/**
 * Count active administrators with permanent,
 * effective super-administrator assignments.
 *
 * The caller must acquire lockAccessControl before
 * invoking this function inside the originating
 * transaction.
 *
 * Account lifecycle services must acquire the same
 * serialization lock before changing administrator
 * availability or privileged role assignments.
 */
export async function countActivePermanentSuperAdministrators(
    connection,
) {
    requireTransaction(connection);

    const row = await queryOne(
        `SELECT COUNT(DISTINCT a.id) AS total
         FROM administrators a
         INNER JOIN administrator_roles ar
            ON ar.administrator_id = a.id
            AND ar.assignment_scope = 'admin'
         INNER JOIN roles r
            ON r.id = ar.role_id
            AND r.role_scope = ar.assignment_scope
         WHERE a.status = 'active'
           AND a.archived_at IS NULL
           AND r.role_scope = 'admin'
           AND r.code = ?
           AND r.is_system = 1
           AND r.is_active = 1
           AND r.archived_at IS NULL
           AND ar.expires_at IS NULL`,
        [ROLE_CODES.SUPER_ADMIN],
        connection,
    );

    if (!row || row.total == null) {
        throw new Error(
            'Super-administrator continuity count unavailable.',
        );
    }

    const total = Number(row.total);

    if (
        !Number.isSafeInteger(total)
        || total < 0
    ) {
        throw new Error(
            'Invalid super-administrator continuity count.',
        );
    }

    return total;
}
