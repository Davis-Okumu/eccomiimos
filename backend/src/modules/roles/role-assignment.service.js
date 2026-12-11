import {
    ROLE_SCOPE,
    ROLE_POLICY,
    ROLE_ASSIGNMENT_CHANGE,
    assertRoleScope,
    assertAdministratorActor,
    assertRoleAssignmentCapacity,
} from './roles.policy.js';

import {
    lockRoleAccount,
    lockRoleByPublicId,
    listRoleAssignments,
    listEffectiveAccountRoles,
    lockRoleAssignment,
    countAccountRoleAssignments,
    insertRoleAssignment,
    updateRoleAssignmentExpiry,
    deleteRoleAssignment,
    insertRoleAssignmentHistory,
    listAccountRoleAssignmentHistory,
    countAccountRoleAssignmentHistory,
} from './roles.repository.js';

import {
    getIdentityTables,
} from '../auth/auth.repository.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    hasExactPermission,
} from '../permissions/permissions.policy.js';

import {
    withAccessControlMutation,
    getAccessControlConnection,
    assertAccessControlMutationAuthorized,
} from './access-control.transaction.js';

import {
    assertAccountRoleMutationSafety,
} from './access-control.escalation.js';

import {
    ACCESS_CONTROL_AUDIT_OPERATION,
    recordAccessControlAudit,
} from './access-control.audit.js';

import {
    queryOne,
} from '../../database/index.js';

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
 * Shared administrator and customer role assignments.
 *
 * Only authorized administrators may manage assignments.
 * Every mutation uses the shared access-control transaction,
 * fresh credential verification, privilege escalation guards,
 * immutable assignment history and transactional audit.
 */

export const ROLE_ASSIGNMENT_SERVICE_POLICY = Object.freeze({
    allowAdministratorAssignments: true,
    allowCustomerAssignments: true,
    allowCustomerSelfManagement: false,
    allowSelfAssignment: false,
    allowCrossScopeAssignment: false,
    allowDuplicateAssignment: false,
    allowExpiringSuperAdministrator: false,
    requireActiveAccountForGrant: true,
    requireActiveRoleForGrant: true,
    requireFreshCredentials: true,
    requireTransactionalAuthorization: true,
    requireTransactionalHistory: true,
    requireTransactionalAudit: true,
    maximumRolesPerAccount:
        ROLE_POLICY.maximumRolesPerAccount,
    maximumPageSize:
        ROLE_POLICY.maximumPageSize,
});

const ASSIGNMENT_OPERATION = Object.freeze({
    ASSIGN: 'assign',
    REVOKE: 'revoke',
    UPDATE_EXPIRY: 'update_expiry',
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

function accountResource(scope) {
    assertRoleScope(scope);

    return scope === ROLE_SCOPE.ADMIN
        ? 'administrators'
        : 'clients';
}

function databaseBoolean(value) {
    return value === true
        || value === 1
        || value === '1';
}

/**
 * Accept an explicit UTC timestamp or Date.
 * Null represents a permanent assignment.
 */

function normalizeExpiry(value) {
    if (value === null) {
        return null;
    }

    if (value instanceof Date) {
        if (!Number.isFinite(value.getTime())) {
            throw new BusinessRuleError();
        }

        return new Date(value.getTime());
    }

    if (
        typeof value !== 'string'
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)
    ) {
        throw new BusinessRuleError();
    }

    const result = new Date(value);

    if (!Number.isFinite(result.getTime())) {
        throw new BusinessRuleError();
    }

    const normalizedInput = value.replace(
        /(?:\.(\d{1,3}))?Z$/,
        (_, fraction) =>
            `.${(fraction ?? '').padEnd(3, '0')}Z`,
    );

    if (result.toISOString() !== normalizedInput) {
        throw new BusinessRuleError();
    }

    return result;
}

function databaseExpiryToMilliseconds(value) {
    if (value == null) {
        return null;
    }

    if (value instanceof Date) {
        const timestamp = value.getTime();

        if (!Number.isFinite(timestamp)) {
            throw new Error('Invalid stored assignment expiry.');
        }

        return timestamp;
    }

    if (
        typeof value !== 'string'
        || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(value)
    ) {
        throw new Error('Invalid stored assignment expiry.');
    }

    const normalized = value
        .replace(' ', 'T')
        .replace(/(\.\d{3})\d+$/, '$1');

    const timestamp = Date.parse(`${normalized}Z`);

    if (!Number.isFinite(timestamp)) {
        throw new Error('Invalid stored assignment expiry.');
    }

    return timestamp;
}

function serializeAssignment(row, now = Date.now()) {
    const expiresAt = row.expires_at ?? null;

    const expiry =
        databaseExpiryToMilliseconds(expiresAt);

    const isExpired =
        expiry !== null && expiry <= now;

    const isActive =
        databaseBoolean(row.is_active);

    const isArchived =
        row.archived_at != null;

    return {
        rolePublicId: row.role_public_id,
        code: row.code,
        name: row.name,
        assignedAt: row.assigned_at,
        expiresAt,
        isExpired,
        isRoleActive: isActive,
        isRoleArchived: isArchived,
        isEffective:
            isActive && !isArchived && !isExpired,
    };
}

function serializeEffectiveRole(row) {
    return {
        publicId: row.public_id,
        scope: row.role_scope,
        code: row.code,
        name: row.name,
        isSystem: databaseBoolean(row.is_system),
        assignedAt: row.assigned_at,
        expiresAt: row.expires_at ?? null,
    };
}

function serializeEffectivePermission(row) {
    return {
        code: row.code,
        resource: row.resource,
        action: row.action,
        accessScope: row.accessScope,
    };
}

function serializeAssignmentHistory(row) {
    return {
        publicId: row.public_id,
        accountScope: row.account_scope,
        rolePublicId: row.role_public_id ?? null,
        roleCode: row.role_code,
        changeType: row.change_type,
        previousExpiry: row.previous_expiry ?? null,
        newExpiry: row.new_expiry ?? null,
        reason: row.reason,
        performedByPublicId:
            row.performed_by_public_id ?? null,
        requestId: row.request_id ?? null,
        createdAt: row.created_at,
    };
}

/**
 * Refresh effective administrator read permissions.
 *
 * The authentication middleware must establish a
 * fully authenticated administrator session first.
 */

async function assertAssignmentReadAuthority(
    auth,
    scope,
    { includePermissions = false } = {},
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

    const required = [
        {
            resource: 'roles',
            action: 'read',
            accessScope: 'all',
        },
        {
            resource: accountResource(scope),
            action: 'read',
            accessScope: 'all',
        },
    ];

    if (includePermissions) {
        required.push({
            resource: 'permissions',
            action: 'read',
            accessScope: 'all',
        });
    }

    for (const permission of required) {
        if (!hasExactPermission(permissions, permission)) {
            throw new AuthorizationError();
        }
    }
}

/**
 * Read-only account lookup.
 *
 * Table names originate exclusively from the
 * existing identity repository's scope allowlist.
 */

async function requireExistingAccount(
    scope,
    publicId,
    executor,
) {
    assertRoleScope(scope);

    const { accounts } = getIdentityTables(scope);

    const account = await queryOne(
        `SELECT id,
                public_id,
                status,
                archived_at
         FROM ${accounts}
         WHERE public_id = ?`,
        [normalizePublicId(publicId)],
        executor,
    );

    if (!account) {
        throw new NotFoundError();
    }

    return account;
}

function assertMutationResult(result) {
    if (!result || result.affectedRows !== 1) {
        throw new ConcurrentModificationError();
    }
}

async function buildAssignmentResult(
    scope,
    account,
    executor,
) {
    const assignments = await listRoleAssignments(
        scope,
        account.id,
        executor,
    );

    const now = Date.now();

    return {
        accountPublicId: account.public_id,
        scope,
        accountStatus: account.status,
        accountArchived: account.archived_at != null,
        items: assignments.map(
            (row) => serializeAssignment(row, now),
        ),
        total: assignments.length,
    };
}

/**
 * List all assignment rows, including expired
 * or inactive role assignments.
 */

export async function getManagedAccountRoles({
    auth,
    scope,
    accountPublicId,
}) {
    await assertAssignmentReadAuthority(auth, scope);

    const account = await requireExistingAccount(
        scope,
        accountPublicId,
    );

    return buildAssignmentResult(scope, account);
}

/**
 * List effective role-derived permissions.
 *
 * This is an administrative inspection endpoint,
 * not a replacement for session authentication.
 */

export async function getManagedAccountPermissions({
    auth,
    scope,
    accountPublicId,
}) {
    await assertAssignmentReadAuthority(
        auth,
        scope,
        { includePermissions: true },
    );

    const account = await requireExistingAccount(
        scope,
        accountPublicId,
    );

    if (
        account.status !== 'active'
        || account.archived_at != null
    ) {
        return {
            accountPublicId: account.public_id,
            scope,
            accountStatus: account.status,
            roles: [],
            permissions: [],
            totalRoles: 0,
            totalPermissions: 0,
        };
    }

    const [roles, permissions] = await Promise.all([
        listEffectiveAccountRoles(
            scope,
            account.id,
        ),
        listEffectivePermissions(
            scope,
            account.id,
        ),
    ]);

    return {
        accountPublicId: account.public_id,
        scope,
        accountStatus: account.status,
        roles: roles.map(serializeEffectiveRole),
        permissions:
            permissions.map(serializeEffectivePermission),
        totalRoles: roles.length,
        totalPermissions: permissions.length,
    };
}

/**
 * Shared assignment mutation boundary.
 *
 * Lock order:
 * access-control sentinel, acting administrator,
 * acting session, target account, target role,
 * assignment relationship.
 */

async function mutateAccountRole(
    {
        auth,
        scope,
        accountPublicId,
        rolePublicId,
        expiresAt,
        reason,
        currentPassword,
        code,
        requestId = null,
    },
    operation,
) {
    assertRoleScope(scope);

    if (
        !Object.values(ASSIGNMENT_OPERATION)
            .includes(operation)
    ) {
        throw new BusinessRuleError();
    }

    const normalizedAccountId =
        normalizePublicId(accountPublicId);

    const normalizedRoleId =
        normalizePublicId(rolePublicId);

    let requestedExpiry = null;

    if (operation === ASSIGNMENT_OPERATION.ASSIGN) {
        requestedExpiry =
            normalizeExpiry(expiresAt ?? null);
    } else if (
        operation === ASSIGNMENT_OPERATION.UPDATE_EXPIRY
    ) {
        if (expiresAt === undefined) {
            throw new BusinessRuleError();
        }

        requestedExpiry =
            normalizeExpiry(expiresAt);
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
                resource: accountResource(scope),
                action: 'update',
            },
        ],
    }, async (context) => {
        assertAccessControlMutationAuthorized(context);

        const connection =
            getAccessControlConnection(context);

        const account = await lockRoleAccount(
            context.targetScope,
            normalizedAccountId,
            connection,
        );

        if (!account) {
            throw new NotFoundError();
        }

        const role = await lockRoleByPublicId(
            context.targetScope,
            normalizedRoleId,
            connection,
        );

        if (!role) {
            throw new NotFoundError();
        }

        const authorized =
            await assertAccountRoleMutationSafety(
                context,
                {
                    accountId: account.id,
                    roleId: role.id,
                    operation,
                    expiresAt: requestedExpiry,
                },
            );

        const existing = await lockRoleAssignment(
            context.targetScope,
            authorized.account.id,
            authorized.role.id,
            connection,
        );

        const identity = {
            scope: context.targetScope,
            accountId: authorized.account.id,
            roleId: authorized.role.id,
        };

        let result;
        let historyChange;
        let auditOperation;
        let previousExpiry = null;
        let newExpiry = null;

        if (operation === ASSIGNMENT_OPERATION.ASSIGN) {
            if (existing) {
                throw new ConflictError();
            }

            const currentCount =
                await countAccountRoleAssignments(
                    context.targetScope,
                    authorized.account.id,
                    connection,
                );

            assertRoleAssignmentCapacity(currentCount);

            newExpiry = authorized.expiresAt;

            result = await insertRoleAssignment({
                ...identity,
                administratorId: context.auth.actorId,
                expiresAt: newExpiry,
            }, connection);

            historyChange =
                ROLE_ASSIGNMENT_CHANGE.ASSIGNED;

            auditOperation =
                ACCESS_CONTROL_AUDIT_OPERATION
                    .ACCOUNT_ROLE_ASSIGNED;

        } else if (
            operation === ASSIGNMENT_OPERATION.REVOKE
        ) {
            if (!existing) {
                throw new NotFoundError();
            }

            previousExpiry =
                existing.expires_at ?? null;

            result = await deleteRoleAssignment(
                identity,
                connection,
            );

            historyChange =
                ROLE_ASSIGNMENT_CHANGE.REVOKED;

            auditOperation =
                ACCESS_CONTROL_AUDIT_OPERATION
                    .ACCOUNT_ROLE_REVOKED;

        } else {
            if (!existing) {
                throw new NotFoundError();
            }

            previousExpiry =
                existing.expires_at ?? null;

            newExpiry = authorized.expiresAt;

            const previousMilliseconds =
                databaseExpiryToMilliseconds(
                    previousExpiry,
                );

            const nextMilliseconds =
                newExpiry === null
                    ? null
                    : newExpiry.getTime();

            if (
                previousMilliseconds === nextMilliseconds
            ) {
                throw new ConflictError();
            }

            result = await updateRoleAssignmentExpiry({
                ...identity,
                expiresAt: newExpiry,
            }, connection);

            historyChange =
                ROLE_ASSIGNMENT_CHANGE.EXPIRY_UPDATED;

            auditOperation =
                ACCESS_CONTROL_AUDIT_OPERATION
                    .ACCOUNT_ROLE_EXPIRY_UPDATED;
        }

        assertMutationResult(result);

        const history =
            await insertRoleAssignmentHistory({
                ...identity,
                roleCode: authorized.role.code,
                changeType: historyChange,
                administratorId: context.auth.actorId,
                previousExpiry,
                newExpiry,
                reason: context.reason,
                requestId: context.requestId,
            }, connection);

        assertMutationResult(history);

        await recordAccessControlAudit(context, {
            operation: auditOperation,
            resourceId: authorized.account.public_id,
            affectedCount: 1,
            changedFieldCount: 1,
        });

        const updated = await buildAssignmentResult(
            context.targetScope,
            authorized.account,
            connection,
        );

        return {
            ...updated,
            operation,
            rolePublicId: authorized.role.public_id,
            historyPublicId: history.publicId,
        };
    });
}

/**
 * Assign an existing active role.
 */

export function assignManagedAccountRole(options) {
    return mutateAccountRole(
        options,
        ASSIGNMENT_OPERATION.ASSIGN,
    );
}

/**
 * Revoke an existing role assignment.
 */

export function revokeManagedAccountRole(options) {
    return mutateAccountRole(
        options,
        ASSIGNMENT_OPERATION.REVOKE,
    );
}

/**
 * Update the expiry of an existing assignment.
 *
 * Explicit null converts an eligible assignment
 * into a permanent assignment.
 */

export function updateManagedAccountRoleExpiry(options) {
    return mutateAccountRole(
        options,
        ASSIGNMENT_OPERATION.UPDATE_EXPIRY,
    );
}

/**
 * Retrieve immutable account role assignment history.
 */

export async function getManagedAccountRoleHistory({
    auth,
    scope,
    accountPublicId,
    page = 1,
    limit = 25,
}) {
    await assertAssignmentReadAuthority(auth, scope);

    const pagination = normalizePagination({
        page,
        limit,
    });

    if (
        pagination.limit
        > ROLE_ASSIGNMENT_SERVICE_POLICY.maximumPageSize
    ) {
        throw new BusinessRuleError();
    }

    const account = await requireExistingAccount(
        scope,
        accountPublicId,
    );

    const filters = {
        scope,
        accountId: account.id,
    };

    const [rows, total] = await Promise.all([
        listAccountRoleAssignmentHistory({
            ...filters,
            limit: pagination.limit,
            offset: pagination.offset,
        }),
        countAccountRoleAssignmentHistory(filters),
    ]);

    return createPaginatedResult(
        rows.map(serializeAssignmentHistory),
        total,
        pagination,
    );
}