import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    assertAccessControlMutationAuthorized,
    getAccessControlConnection,
} from './access-control.transaction.js';

import {
    ROLE_SCOPE,
    assertRoleScope,
} from './roles.policy.js';

/**
 * Shared transactional audit policy.
 *
 * Audit records must be persisted using the originating
 * access-control transaction connection.
 */

export const ACCESS_CONTROL_AUDIT_POLICY =
    Object.freeze({
        requireAuthorizedMutationContext: true,
        requireSuccessfulAuditInsertion: true,
        requireAuditBeforeCommit: true,
        allowIndependentTransaction: false,
        allowCredentialMetadata: false,
        allowArbitraryMetadata: false,
        allowUnauditedMutation: false,
    });

export const ACCESS_CONTROL_AUDIT_OPERATION =
    Object.freeze({
        ROLE_CREATED: 'role_created',
        ROLE_UPDATED: 'role_updated',
        ROLE_ARCHIVED: 'role_archived',
        ROLE_RESTORED: 'role_restored',
        ROLE_STATUS_CHANGED: 'role_status_changed',
        ROLE_PERMISSION_GRANTED: 'role_permission_granted',
        ROLE_PERMISSION_REVOKED: 'role_permission_revoked',
        ACCOUNT_ROLE_ASSIGNED: 'account_role_assigned',
        ACCOUNT_ROLE_REVOKED: 'account_role_revoked',
        ACCOUNT_ROLE_EXPIRY_UPDATED:
            'account_role_expiry_updated',
    });

const operationDefinitions = Object.freeze({
    role_created: Object.freeze({
        action: 'create',
        resource: 'role',
        severity: 'info',
    }),

    role_updated: Object.freeze({
        action: 'update',
        resource: 'role',
        severity: 'info',
    }),

    role_archived: Object.freeze({
        action: 'archive',
        resource: 'role',
        severity: 'warning',
    }),

    role_restored: Object.freeze({
        action: 'restore',
        resource: 'role',
        severity: 'warning',
    }),

    role_status_changed: Object.freeze({
        action: 'status_changed',
        resource: 'role',
        severity: 'warning',
    }),

    role_permission_granted: Object.freeze({
        action: 'permission_changed',
        resource: 'role_permission',
        severity: 'warning',
    }),

    role_permission_revoked: Object.freeze({
        action: 'permission_changed',
        resource: 'role_permission',
        severity: 'warning',
    }),

    account_role_assigned: Object.freeze({
        action: 'role_assigned',
        resource: 'account_role',
        severity: 'warning',
    }),

    account_role_revoked: Object.freeze({
        action: 'permission_changed',
        resource: 'account_role',
        severity: 'warning',
    }),

    account_role_expiry_updated: Object.freeze({
        action: 'update',
        resource: 'account_role',
        severity: 'warning',
    }),
});

const auditStates = new WeakMap();

const publicIdPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function assertPublicIdentifier(value) {
    if (
        typeof value !== 'string'
        || !publicIdPattern.test(value)
    ) {
        throw new TypeError(
            'Invalid access-control audit identifier.',
        );
    }

    return value.toLowerCase();
}

function assertAffectedCount(value) {
    if (
        !Number.isSafeInteger(value)
        || value < 1
    ) {
        throw new TypeError(
            'Invalid access-control affected count.',
        );
    }

    return value;
}

function getAuditState(context) {
    assertAccessControlMutationAuthorized(context);

    let state = auditStates.get(context);

    if (!state) {
        state = {
            pending: 0,
            completed: 0,
            failed: false,
            sealed: false,
        };

        auditStates.set(context, state);
    }

    return state;
}

/**
 * Resolve an allowlisted audit operation.
 *
 * Arbitrary action names and resource types are not
 * accepted from mutation callers.
 */

export function resolveAccessControlAuditOperation(
    operation,
    scope,
) {
    assertRoleScope(scope);

    if (
        typeof operation !== 'string'
        || !Object.hasOwn(
            operationDefinitions,
            operation,
        )
    ) {
        throw new TypeError(
            'Unsupported access-control audit operation.',
        );
    }

    const definition =
        operationDefinitions[operation];

    const scopePrefix =
        scope === ROLE_SCOPE.ADMIN
            ? 'admin'
            : 'client';

    return Object.freeze({
        action: definition.action,
        resourceType:
            `${scopePrefix}_${definition.resource}`,
        severity: definition.severity,
        reasonCode: operation.toUpperCase(),
    });
}

/**
 * Persist a successful access-control audit event.
 *
 * resourceId must identify the authoritative role or
 * account affected by the operation.
 *
 * Detailed role and permission relationships belong
 * in their dedicated transactional history tables.
 */

export async function recordAccessControlAudit(
    context,
    {
        operation,
        resourceId,
        affectedCount = 1,
        changedFieldCount,
    } = {},
) {
    const state = getAuditState(context);

    if (state.sealed || state.failed) {
        throw new AuthorizationError();
    }

    state.pending += 1;

    try {
        const connection =
            getAccessControlConnection(context);

        const definition =
            resolveAccessControlAuditOperation(
                operation,
                context.targetScope,
            );

        const normalizedId =
            assertPublicIdentifier(resourceId);

        const normalizedCount =
            assertAffectedCount(affectedCount);

        if (
            context.auth.actorType !== 'admin'
        ) {
            throw new AuthorizationError();
        }

        const metadata = {
            affectedCount: normalizedCount,
            reasonCode: definition.reasonCode,
        };

        if (changedFieldCount !== undefined) {
            if (
                !Number.isSafeInteger(changedFieldCount)
                || changedFieldCount < 0
            ) {
                throw new TypeError(
                    'Invalid changed field count.',
                );
            }

            metadata.changedFieldCount =
                changedFieldCount;
        }

        const result = await recordAuditEvent(
            {
                auth: context.auth,
                action: definition.action,
                resourceType:
                    definition.resourceType,
                resourceId: normalizedId,
                outcome: 'success',
                severity: definition.severity,
                requestId: context.requestId,
                metadata,
            },
            connection,
        );

        if (
            !result
            || result.affectedRows !== 1
        ) {
            throw new Error(
                'Required access-control audit insertion failed.',
            );
        }

        state.completed += 1;

        return Object.freeze({
            recorded: true,
            operation,
            resourceId: normalizedId,
        });
    } catch (error) {
        state.failed = true;

        throw error;
    } finally {
        state.pending -= 1;
    }
}

/**
 * Enforce audit completion before returning from the
 * originating mutation callback.
 *
 * A successful callback without an audit record must
 * not commit its database changes.
 */

export function assertAccessControlAuditCompleted(
    context,
) {
    assertAccessControlMutationAuthorized(context);

    const state = auditStates.get(context);

    if (
        !state
        || state.failed
        || state.sealed
        || state.pending !== 0
        || state.completed < 1
    ) {
        throw new Error(
            'Access-control mutation requires a completed audit.',
        );
    }

    state.sealed = true;

    return true;
}
