import {
    ROLE_CODES,
    ADMIN_ROLE_CODES,
    SYSTEM_ROLE_CODES,
} from '../../constants/roles.constants.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    BusinessRuleError,
} from '../../errors/business.error.js';

export const ROLE_SCOPE = Object.freeze({
    ADMIN: 'admin',
    CLIENT: 'client',
});

export const ROLE_ASSIGNMENT_CHANGE = Object.freeze({
    ASSIGNED: 'assigned',
    REVOKED: 'revoked',
    EXPIRY_UPDATED: 'expiry_updated',
});

export const ROLE_POLICY = Object.freeze({
    maximumCodeLength: 100,
    maximumNameLength: 150,
    maximumDescriptionLength: 5000,
    maximumReasonLength: 500,
    maximumRolesPerAccount: 25,
    maximumPermissionsPerRole: 500,
    maximumAssignmentDays: 365,
    maximumPageSize: 100,
    allowSelfAssignment: false,
    allowCrossScopeAssignment: false,
    allowSystemRoleMutation: false,
    allowExpiringSuperAdminAssignment: false,
    requireMutationReason: true,
    requireRowVersion: true,
    requireTransactionalAuthorization: true,
    requireTransactionalHistory: true,
    requireTransactionalAudit: true,
});

export const ROLE_MANAGEMENT_PERMISSIONS = Object.freeze({
    READ: 'roles.read',
    MANAGE: 'roles.manage',
});

export const RESERVED_ROLE_CODES = Object.freeze([
    ...new Set([
        ...ADMIN_ROLE_CODES,
        ...SYSTEM_ROLE_CODES,
        ROLE_CODES.CLIENT,
    ]),
]);

export function assertRoleScope(scope) {
    if (!Object.values(ROLE_SCOPE).includes(scope)) {
        throw new BusinessRuleError();
    }

    return scope;
}

export function assertRoleCode(code) {
    if (
        typeof code !== 'string'
        || code.length > ROLE_POLICY.maximumCodeLength
        || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(code)
    ) {
        throw new BusinessRuleError();
    }

    return code;
}

export function assertCustomRoleCode(code) {
    assertRoleCode(code);

    if (RESERVED_ROLE_CODES.includes(code)) {
        throw new BusinessRuleError();
    }

    return code;
}

export function assertDatabaseIdentity(value) {
    const normalized =
        typeof value === 'bigint'
        || typeof value === 'string'
        || (
            typeof value === 'number'
            && Number.isSafeInteger(value)
        )
            ? String(value)
            : '';

    if (
        !/^[1-9][0-9]{0,19}$/.test(normalized)
        || BigInt(normalized) > 18446744073709551615n
    ) {
        throw new BusinessRuleError();
    }

    return normalized;
}

export function assertRoleVersion(version) {
    return assertDatabaseIdentity(version);
}

export function assertMutationReason(reason) {
    if (typeof reason !== 'string') {
        throw new BusinessRuleError();
    }

    const normalized = reason.trim();

    if (
        normalized.length < 1
        || normalized.length > ROLE_POLICY.maximumReasonLength
    ) {
        throw new BusinessRuleError();
    }

    return normalized;
}

export function isProtectedSystemRole(role) {
    if (!role || typeof role !== 'object') {
        throw new BusinessRuleError();
    }

    return (
        role.is_system === 1
        || role.is_system === '1'
        || role.is_system === true
        || role.isSystem === 1
        || role.isSystem === '1'
        || role.isSystem === true
        || SYSTEM_ROLE_CODES.includes(role.code)
    );
}

export function assertMutableRole(role) {
    if (isProtectedSystemRole(role)) {
        throw new AuthorizationError();
    }

    return role;
}

export function assertAssignableRole(role, accountScope) {
    assertRoleScope(accountScope);

    if (!role || typeof role !== 'object') {
        throw new BusinessRuleError();
    }

    const scope = role.role_scope ?? role.roleScope;
    const active = role.is_active ?? role.isActive;
    const archivedAt = role.archived_at ?? role.archivedAt;

    if (scope !== accountScope) {
        throw new AuthorizationError();
    }

    if (
        ![1, '1', true].includes(active)
        || archivedAt != null
    ) {
        throw new BusinessRuleError();
    }

    return role;
}

export function assertAdministratorActor(auth) {
    if (
        !auth
        || auth.actorType !== ROLE_SCOPE.ADMIN
        || !auth.actorId
        || !auth.sessionId
    ) {
        throw new AuthorizationError();
    }

    assertDatabaseIdentity(auth.actorId);
    assertDatabaseIdentity(auth.sessionId);

    return auth;
}

export function assertNotSelfRoleMutation({
    auth,
    targetScope,
    targetAccountId,
}) {
    assertAdministratorActor(auth);
    assertRoleScope(targetScope);

    const targetId =
        assertDatabaseIdentity(targetAccountId);

    if (
        targetScope === ROLE_SCOPE.ADMIN
        && String(auth.actorId) === targetId
    ) {
        throw new AuthorizationError();
    }

    return true;
}

export function assertAssignmentExpiry(
    expiresAt,
    {
        roleCode,
        now = new Date(),
    } = {},
) {
    assertRoleCode(roleCode);

    if (expiresAt === null || expiresAt === undefined) {
        return null;
    }

    if (roleCode === ROLE_CODES.SUPER_ADMIN) {
        throw new BusinessRuleError();
    }

    if (
        !(expiresAt instanceof Date)
        || !Number.isFinite(expiresAt.getTime())
        || !(now instanceof Date)
        || !Number.isFinite(now.getTime())
    ) {
        throw new BusinessRuleError();
    }

    const maximumExpiry =
        now.getTime()
        + ROLE_POLICY.maximumAssignmentDays
            * 24 * 60 * 60 * 1000;

    if (
        expiresAt.getTime() <= now.getTime()
        || expiresAt.getTime() > maximumExpiry
    ) {
        throw new BusinessRuleError();
    }

    return new Date(expiresAt.getTime());
}

export function assertRoleAssignmentCapacity(
    currentCount,
) {
    if (
        !Number.isSafeInteger(currentCount)
        || currentCount < 0
        || currentCount >= ROLE_POLICY.maximumRolesPerAccount
    ) {
        throw new BusinessRuleError();
    }

    return true;
}

/**
 * The supplied count must be calculated inside the
 * access-control mutation transaction after acquiring
 * the shared access-control serialization lock.
 *
 * Count only active, non-archived administrators with
 * an effective, non-expiring super_admin assignment.
 */
export function assertSuperAdminContinuity(
    remainingActiveSuperAdmins,
) {
    if (
        !Number.isSafeInteger(remainingActiveSuperAdmins)
        || remainingActiveSuperAdmins < 1
    ) {
        throw new BusinessRuleError();
    }

    return true;
}

/**
 * Super-administrator assignment and revocation require
 * a current database-derived super_admin role.
 *
 * The role list must not originate from request input
 * or a previously cached frontend identity.
 */
export function assertSuperAdminRoleAuthority(
    effectiveActorRoles,
) {
    if (
        !Array.isArray(effectiveActorRoles)
        || !effectiveActorRoles.some(
            (role) =>
                role?.code === ROLE_CODES.SUPER_ADMIN
                && (
                    role.role_scope
                    ?? role.roleScope
                ) === ROLE_SCOPE.ADMIN,
        )
    ) {
        throw new AuthorizationError();
    }

    return true;
}
