import {
    ROLE_SCOPE,
    ROLE_POLICY,
    assertRoleScope,
    assertCustomRoleCode,
    assertAdministratorActor,
    assertRoleVersion,
    assertMutableRole,
    isProtectedSystemRole,
} from './roles.policy.js';

import {
    listManagedRoles,
    countManagedRoles,
    findRoleByCode,
    findRoleByPublicId,
    lockRoleByPublicId,
    insertCustomRole,
    updateCustomRole,
    archiveCustomRole,
    restoreCustomRole,
    setCustomRoleActive,
    countRoleAssignments,
    listRoleAssignedAccounts,
    listRoleAssignmentHistory,
    countRoleAssignmentHistory,
} from './roles.repository.js';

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
    assertRoleMutationSafety,
} from './access-control.escalation.js';

import {
    ACCESS_CONTROL_AUDIT_OPERATION,
    recordAccessControlAudit,
} from './access-control.audit.js';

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
    DuplicateResourceError,
    ConcurrentModificationError,
} from '../../errors/conflict.error.js';

/**
 * Shared administrator and customer role management.
 *
 * Management is restricted to authenticated administrators.
 * Customers cannot create or modify their own privileges.
 *
 * All writes use the originating access-control transaction.
 */

export const ROLE_SERVICE_POLICY = Object.freeze({
    allowAdministratorRoleManagement: true,
    allowCustomerRoleManagement: true,
    allowCustomerSelfManagement: false,
    allowSystemRoleMutation: false,
    allowRoleCodeMutation: false,
    allowArchiveWithAssignments: false,
    allowAutomaticActivationOnRestore: false,
    requireExplicitActivation: true,
    requireOptimisticConcurrency: true,
    requireFreshMutationCredentials: true,
    requireTransactionalAudit: true,
});

const publicIdPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function assertPublicId(value) {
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

function normalizeRoleName(value) {
    if (typeof value !== 'string') {
        throw new BusinessRuleError();
    }

    const name = value.trim();

    if (
        name.length < 1
        || name.length > ROLE_POLICY.maximumNameLength
    ) {
        throw new BusinessRuleError();
    }

    return name;
}

function normalizeRoleDescription(value) {
    if (value == null) {
        return null;
    }

    if (typeof value !== 'string') {
        throw new BusinessRuleError();
    }

    const description = value.trim();

    if (
        description.length
        > ROLE_POLICY.maximumDescriptionLength
    ) {
        throw new BusinessRuleError();
    }

    return description || null;
}

function normalizeBoolean(value) {
    if (typeof value !== 'boolean') {
        throw new BusinessRuleError();
    }

    return value;
}

function normalizeRolePagination(query = {}) {
    const pagination = normalizePagination(query);

    if (
        pagination.limit > ROLE_POLICY.maximumPageSize
    ) {
        throw new BusinessRuleError();
    }

    return pagination;
}

/**
 * Return only explicitly approved response properties.
 * Internal database identifiers are not exposed.
 */

function serializeRole(role) {
    if (!role) {
        throw new NotFoundError();
    }

    return {
        publicId: role.public_id,
        scope: role.role_scope,
        code: role.code,
        name: role.name,
        description: role.description ?? null,
        isSystem: databaseBoolean(role.is_system),
        isProtected: isProtectedSystemRole(role),
        isActive: databaseBoolean(role.is_active),
        archivedAt: role.archived_at ?? null,
        rowVersion: assertRoleVersion(role.row_version),
        createdAt: role.created_at ?? null,
        updatedAt: role.updated_at ?? null,
    };
}

function serializeAssignedAccount(row) {
    return {
        publicId: row.account_public_id,
        firstName: row.first_name,
        lastName: row.last_name,
        status: row.status,
        assignedAt: row.assigned_at,
        expiresAt: row.expires_at ?? null,
        isExpired: databaseBoolean(row.is_expired),
    };
}

function serializeAssignmentHistory(row) {
    return {
        publicId: row.public_id,
        accountScope: row.account_scope,
        accountPublicId: row.account_public_id ?? null,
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

function accountResource(scope) {
    assertRoleScope(scope);

    return scope === ROLE_SCOPE.ADMIN
        ? 'administrators'
        : 'clients';
}

function requiredMutationPermissions(scope) {
    return [
        {
            resource: 'roles',
            action: 'manage',
        },
        {
            resource: accountResource(scope),
            action: 'update',
        },
    ];
}

/**
 * Read authorization is re-evaluated against the
 * administrator's effective database permissions.
 *
 * Authentication middleware must establish the session
 * before invoking these service functions.
 */

async function assertRoleReadAuthority(
    auth,
    scope,
    { includeAccounts = false } = {},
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
        resource: 'roles',
        action: 'read',
        accessScope: 'all',
    })) {
        throw new AuthorizationError();
    }

    if (
        includeAccounts
        && !hasExactPermission(permissions, {
            resource: accountResource(scope),
            action: 'read',
            accessScope: 'all',
        })
    ) {
        throw new AuthorizationError();
    }

    return true;
}

async function requireExistingRole(
    scope,
    publicId,
    executor,
) {
    const role = await findRoleByPublicId(
        assertRoleScope(scope),
        assertPublicId(publicId),
        executor,
    );

    if (!role) {
        throw new NotFoundError();
    }

    return role;
}

function assertExpectedVersion(role, expectedVersion) {
    const expected = assertRoleVersion(expectedVersion);
    const actual = assertRoleVersion(role.row_version);

    if (actual !== expected) {
        throw new ConcurrentModificationError();
    }

    return expected;
}

function assertMutationResult(result) {
    if (!result || result.affectedRows !== 1) {
        throw new ConcurrentModificationError();
    }
}

function assertRoleNotArchived(role) {
    if (role.archived_at != null) {
        throw new ConflictError();
    }
}

function assertRoleArchived(role) {
    if (role.archived_at == null) {
        throw new ConflictError();
    }
}

function mutationOptions({
    auth,
    scope,
    reason,
    currentPassword,
    code,
    requestId = null,
}) {
    return {
        auth,
        targetScope: assertRoleScope(scope),
        reason,
        currentPassword,
        code,
        requestId,
        requiredPermissions:
            requiredMutationPermissions(scope),
    };
}

/**
 * Lock the role and apply the existing escalation guards.
 */

async function lockMutableRole(
    context,
    publicId,
    rowVersion,
) {
    assertAccessControlMutationAuthorized(context);

    const connection =
        getAccessControlConnection(context);

    const role = await lockRoleByPublicId(
        context.targetScope,
        assertPublicId(publicId),
        connection,
    );

    if (!role) {
        throw new NotFoundError();
    }

    assertMutableRole(role);
    assertExpectedVersion(role, rowVersion);

    const authorizedRole =
        await assertRoleMutationSafety(
            context,
            role.id,
        );

    assertExpectedVersion(
        authorizedRole,
        rowVersion,
    );

    return authorizedRole;
}

async function finalizeRoleMutation(
    context,
    publicId,
    operation,
    changedFieldCount,
) {
    const connection =
        getAccessControlConnection(context);

    const role = await requireExistingRole(
        context.targetScope,
        publicId,
        connection,
    );

    await recordAccessControlAudit(context, {
        operation,
        resourceId: role.public_id,
        affectedCount: 1,
        changedFieldCount,
    });

    return serializeRole(role);
}

/**
 * List administrator or customer roles.
 */

export async function listRolesForManagement({
    auth,
    scope,
    includeArchived = false,
    page = 1,
    limit = 25,
}) {
    await assertRoleReadAuthority(auth, scope);

    normalizeBoolean(includeArchived);

    const pagination = normalizeRolePagination({
        page,
        limit,
    });

    const filters = {
        scope,
        includeArchived,
    };

    const [rows, total] = await Promise.all([
        listManagedRoles({
            ...filters,
            limit: pagination.limit,
            offset: pagination.offset,
        }),
        countManagedRoles(filters),
    ]);

    return createPaginatedResult(
        rows.map(serializeRole),
        total,
        pagination,
    );
}

/**
 * Retrieve a role using its public identifier.
 */

export async function getManagedRole({
    auth,
    scope,
    publicId,
}) {
    await assertRoleReadAuthority(auth, scope);

    return serializeRole(
        await requireExistingRole(scope, publicId),
    );
}

/**
 * Create an empty custom role.
 *
 * Permission assignment is intentionally separate.
 * No privileges are inherited automatically.
 *
 * roleCode identifies the role.
 * code contains the fresh MFA proof.
 */

export async function createManagedRole({
    auth,
    scope,
    roleCode,
    name,
    description = null,
    reason,
    currentPassword,
    code,
    requestId = null,
}) {
    const normalizedCode =
        assertCustomRoleCode(roleCode);

    const normalizedName =
        normalizeRoleName(name);

    const normalizedDescription =
        normalizeRoleDescription(description);

    return withAccessControlMutation(
        mutationOptions({
            auth,
            scope,
            reason,
            currentPassword,
            code,
            requestId,
        }),
        async (context) => {
            assertAccessControlMutationAuthorized(
                context,
            );

            const connection =
                getAccessControlConnection(context);

            const existing = await findRoleByCode(
                context.targetScope,
                normalizedCode,
                connection,
            );

            if (existing) {
                throw new DuplicateResourceError();
            }

            const result = await insertCustomRole({
                scope: context.targetScope,
                code: normalizedCode,
                name: normalizedName,
                description: normalizedDescription,
                administratorId: context.auth.actorId,
            }, connection);

            assertMutationResult(result);

            return finalizeRoleMutation(
                context,
                result.publicId,
                ACCESS_CONTROL_AUDIT_OPERATION.ROLE_CREATED,
                3,
            );
        },
    );
}

/**
 * Update role metadata without changing its code,
 * scope, system status or permissions.
 */

export async function updateManagedRole({
    auth,
    scope,
    publicId,
    rowVersion,
    name,
    description,
    reason,
    currentPassword,
    code,
    requestId = null,
}) {
    assertPublicId(publicId);
    assertRoleVersion(rowVersion);

    if (
        name === undefined
        && description === undefined
    ) {
        throw new BusinessRuleError();
    }

    const normalizedName =
        name === undefined
            ? undefined
            : normalizeRoleName(name);

    const normalizedDescription =
        description === undefined
            ? undefined
            : normalizeRoleDescription(description);

    return withAccessControlMutation(
        mutationOptions({
            auth,
            scope,
            reason,
            currentPassword,
            code,
            requestId,
        }),
        async (context) => {
            const role = await lockMutableRole(
                context,
                publicId,
                rowVersion,
            );

            assertRoleNotArchived(role);

            const nextName =
                normalizedName === undefined
                    ? role.name
                    : normalizedName;

            const nextDescription =
                normalizedDescription === undefined
                    ? role.description ?? null
                    : normalizedDescription;

            const changedFieldCount =
                Number(nextName !== role.name)
                + Number(
                    nextDescription
                    !== (role.description ?? null),
                );

            if (changedFieldCount === 0) {
                throw new ConflictError();
            }

            const connection =
                getAccessControlConnection(context);

            const result = await updateCustomRole({
                roleId: role.id,
                scope: context.targetScope,
                rowVersion,
                name: nextName,
                description: nextDescription,
                administratorId: context.auth.actorId,
            }, connection);

            assertMutationResult(result);

            return finalizeRoleMutation(
                context,
                role.public_id,
                ACCESS_CONTROL_AUDIT_OPERATION.ROLE_UPDATED,
                changedFieldCount,
            );
        },
    );
}

/**
 * Archive a custom role.
 *
 * Existing assignment rows must be explicitly revoked
 * before archival, including expired assignments.
 */

export async function archiveManagedRole({
    auth,
    scope,
    publicId,
    rowVersion,
    reason,
    currentPassword,
    code,
    requestId = null,
}) {
    assertPublicId(publicId);
    assertRoleVersion(rowVersion);

    return withAccessControlMutation(
        mutationOptions({
            auth,
            scope,
            reason,
            currentPassword,
            code,
            requestId,
        }),
        async (context) => {
            const role = await lockMutableRole(
                context,
                publicId,
                rowVersion,
            );

            assertRoleNotArchived(role);

            const connection =
                getAccessControlConnection(context);

            const assignments =
                await countRoleAssignments(
                    context.targetScope,
                    role.id,
                    connection,
                );

            if (assignments !== 0) {
                throw new ConflictError();
            }

            const result = await archiveCustomRole({
                roleId: role.id,
                scope: context.targetScope,
                rowVersion,
                administratorId: context.auth.actorId,
            }, connection);

            assertMutationResult(result);

            return finalizeRoleMutation(
                context,
                role.public_id,
                ACCESS_CONTROL_AUDIT_OPERATION.ROLE_ARCHIVED,
                databaseBoolean(role.is_active) ? 2 : 1,
            );
        },
    );
}

/**
 * Restore an archived role to an inactive state.
 */

export async function restoreManagedRole({
    auth,
    scope,
    publicId,
    rowVersion,
    reason,
    currentPassword,
    code,
    requestId = null,
}) {
    assertPublicId(publicId);
    assertRoleVersion(rowVersion);

    return withAccessControlMutation(
        mutationOptions({
            auth,
            scope,
            reason,
            currentPassword,
            code,
            requestId,
        }),
        async (context) => {
            const role = await lockMutableRole(
                context,
                publicId,
                rowVersion,
            );

            assertRoleArchived(role);

            const connection =
                getAccessControlConnection(context);

            const result = await restoreCustomRole({
                roleId: role.id,
                scope: context.targetScope,
                rowVersion,
                administratorId: context.auth.actorId,
            }, connection);

            assertMutationResult(result);

            return finalizeRoleMutation(
                context,
                role.public_id,
                ACCESS_CONTROL_AUDIT_OPERATION.ROLE_RESTORED,
                1,
            );
        },
    );
}

/**
 * Explicitly activate or deactivate a custom role.
 *
 * Deactivation preserves assignments but prevents the
 * role from contributing effective permissions.
 */

export async function setManagedRoleStatus({
    auth,
    scope,
    publicId,
    rowVersion,
    active,
    reason,
    currentPassword,
    code,
    requestId = null,
}) {
    assertPublicId(publicId);
    assertRoleVersion(rowVersion);
    normalizeBoolean(active);

    return withAccessControlMutation(
        mutationOptions({
            auth,
            scope,
            reason,
            currentPassword,
            code,
            requestId,
        }),
        async (context) => {
            const role = await lockMutableRole(
                context,
                publicId,
                rowVersion,
            );

            assertRoleNotArchived(role);

            if (
                databaseBoolean(role.is_active)
                === active
            ) {
                throw new ConflictError();
            }

            const connection =
                getAccessControlConnection(context);

            const result = await setCustomRoleActive({
                roleId: role.id,
                scope: context.targetScope,
                rowVersion,
                active,
                administratorId: context.auth.actorId,
            }, connection);

            assertMutationResult(result);

            return finalizeRoleMutation(
                context,
                role.public_id,
                ACCESS_CONTROL_AUDIT_OPERATION.ROLE_STATUS_CHANGED,
                1,
            );
        },
    );
}

/**
 * Explicit activation convenience operation.
 */

export function activateManagedRole(options) {
    return setManagedRoleStatus({
        ...options,
        active: true,
    });
}

/**
 * Explicit deactivation convenience operation.
 */

export function deactivateManagedRole(options) {
    return setManagedRoleStatus({
        ...options,
        active: false,
    });
}

/**
 * List accounts assigned to a particular role.
 *
 * The existing repository has no non-transactional
 * assignment count function. Use bounded pagination
 * with one additional record when possible.
 */

export async function getManagedRoleAssignedAccounts({
    auth,
    scope,
    publicId,
    page = 1,
    limit = 25,
}) {
    await assertRoleReadAuthority(
        auth,
        scope,
        { includeAccounts: true },
    );

    const pagination = normalizeRolePagination({
        page,
        limit,
    });

    const role = await requireExistingRole(
        scope,
        publicId,
    );

    const rows = await listRoleAssignedAccounts({
        scope,
        roleId: role.id,
        limit: pagination.limit,
        offset: pagination.offset,
    });

    let hasNextPage = false;

    if (rows.length === pagination.limit) {
        const nextOffset =
            pagination.offset + pagination.limit;

        if (!Number.isSafeInteger(nextOffset)) {
            throw new BusinessRuleError();
        }

        const nextRows =
            await listRoleAssignedAccounts({
                scope,
                roleId: role.id,
                limit: 1,
                offset: nextOffset,
            });

        hasNextPage = nextRows.length > 0;
    }

    return {
        items: rows.map(serializeAssignedAccount),
        pagination: {
            page: pagination.page,
            limit: pagination.limit,
            hasNextPage,
            hasPreviousPage: pagination.page > 1,
            nextPage: hasNextPage
                ? pagination.page + 1
                : null,
            previousPage: pagination.page > 1
                ? pagination.page - 1
                : null,
        },
    };
}

/**
 * Retrieve immutable role assignment history.
 */

export async function getManagedRoleAssignmentHistory({
    auth,
    scope,
    publicId,
    page = 1,
    limit = 25,
}) {
    await assertRoleReadAuthority(
        auth,
        scope,
        { includeAccounts: true },
    );

    const pagination = normalizeRolePagination({
        page,
        limit,
    });

    const role = await requireExistingRole(
        scope,
        publicId,
    );

    const filters = {
        scope,
        roleId: role.id,
    };

    const [rows, total] = await Promise.all([
        listRoleAssignmentHistory({
            ...filters,
            limit: pagination.limit,
            offset: pagination.offset,
        }),
        countRoleAssignmentHistory(filters),
    ]);

    return createPaginatedResult(
        rows.map(serializeAssignmentHistory),
        total,
        pagination,
    );
}
