import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    buildCommercialMutationTarget,
} from './commercial.intent.js';

import {
    lockClearanceApprovalTarget,
    lockClearanceRevocationTarget,
} from './sale.evidence.target.repository.js';

const ACTION_OPERATIONS = Object.freeze({
    approve_clearance: OP.CLEARANCE_APPROVE,
    revoke_clearance: OP.CLEARANCE_REVOKE,
});

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function resolveOperation(action) {
    requireCondition(
        typeof action === 'string' &&
        Object.hasOwn(ACTION_OPERATIONS, action),
    );

    return ACTION_OPERATIONS[action];
}

function sameId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

export function createClearanceAuthorizationAdapters({
    security,
} = {}) {
    for (const name of [
        'authorizeAdministratorOperation',
        'assertFreshOperationAuthorization',
        'authorizeResourceMutation',
    ]) {
        if (typeof security?.[name] !== 'function') {
            throw new TypeError(
                `Commercial security dependency required: ${name}.`,
            );
        }
    }

    async function authorizeClearanceAdministrator({
        authorizationContext,
        action,
    }, connection) {
        assertCommercialTransaction(connection);

        const operation = resolveOperation(action);

        const authorized =
            await security.authorizeAdministratorOperation(
                authorizationContext,
                operation,
            );

        const administratorId =
            normalizeDatabaseId(
                authorized.administratorId,
            );

        const current =
            await security.assertFreshOperationAuthorization({
                authorizationContext,
                administratorId,
                operation,
            }, connection);

        requireCondition(
            sameId(
                current.administratorId,
                administratorId,
            ),
        );

        const auditContext =
            assertAuditContext(
                current.auditContext,
            );

        requireCondition(
            auditContext.actorType === 'admin' &&
            auditContext.source === 'http' &&
            sameId(
                auditContext.administratorId,
                administratorId,
            ),
        );

        return Object.freeze({
            administratorId,
            auditContext,
        });
    }

    async function assertClearanceMutationProof({
        authorizationContext,
        administratorId,
        action,
        resourceId,
        resourceRowVersion,
        proofToken,
        intent,
    }, connection) {
        assertCommercialTransaction(connection);

        const operation = resolveOperation(action);

        const target =
            buildCommercialMutationTarget({
                operation,
                resourceId,
                resourceVersion: resourceRowVersion,
                input: intent,
            });

        const actor =
            await authorizeClearanceAdministrator({
                authorizationContext,
                action,
            }, connection);

        requireCondition(
            sameId(
                actor.administratorId,
                administratorId,
            ),
        );

        const locked =
            operation === OP.CLEARANCE_APPROVE
                ? await lockClearanceApprovalTarget({
                    type: target.intent.type,

                    resourceId:
                        target.resourceId,

                    resourceRowVersion:
                        target.resourceVersion,
                }, connection)
                : await lockClearanceRevocationTarget(
                    target.intent.evidenceId,
                    connection,
                );

        requireCondition(
            locked.resource.public_id ===
                target.resourceId &&
            sameId(
                locked.resource.row_version,
                target.resourceVersion,
            ),
        );

        const verified =
            await security.authorizeResourceMutation({
                authorizationContext,

                administratorId:
                    actor.administratorId,

                operation,

                property:
                    locked.property,

                resource:
                    locked.resource,

                proofToken,

                intent:
                    target.intent,
            }, connection);

        requireCondition(verified === true);

        return true;
    }

    return Object.freeze({
        authorizeClearanceAdministrator,
        assertClearanceMutationProof,
    });
}

export const CLEARANCE_AUTHORIZATION_CAPABILITIES =
    Object.freeze({
        sharedCommercialSecurity: true,
        explicitActionMapping: true,
        freshPermissionVerification: true,
        trustedAuditContext: true,
        canonicalMutationIntent: true,
        resourceVersionBinding: true,
        persistentProofConsumption: true,
        originatingTransactionPreserved: true,
        independentAuthorizationBoundary: false,
        activationReady: false,
    });
