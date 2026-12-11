import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    withCommercialTransaction,
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

import {
    validateClearanceApproval,
    validateClearanceRevocation,
} from './sale.evidence.admin.validation.js';

import {
    lockClearanceApprovalTarget,
    lockClearanceRevocationTarget,
} from './sale.evidence.target.repository.js';

import {
    lockClearanceEvidence,
    lockCurrentClearanceEvidence,
    insertClearanceEvidence,
    insertClearanceRevocation,
} from './sale.evidence.repository.js';

import {
    assertClearanceEvidenceBinding,
} from './sale.evidence.policy.js';

import {
    recordClearanceAudit,
} from './sale.evidence.audit.js';

export const CLEARANCE_ADMIN_ACTION = Object.freeze({
    APPROVE: 'approve_clearance',
    REVOKE: 'revoke_clearance',
});

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function assertEnabled() {
    requireCondition(
        COMMERCIAL_ACTIVATION_ENABLED === true,
    );
}

function sameId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

function assertNullableId(left, right) {
    if (left === null || right === null) {
        requireCondition(left === right);
        return;
    }

    requireCondition(sameId(left, right));
}

export function createClearanceAdministration({
    authorizeClearanceAdministrator,
    assertClearanceMutationProof,
    verifyApprovalEvidence,
} = {}) {
    const dependencies = {
        authorizeClearanceAdministrator,
        assertClearanceMutationProof,
        verifyApprovalEvidence,
    };

    for (const [name, dependency] of
        Object.entries(dependencies)) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                `${name} is required.`,
            );
        }
    }

    async function resolveActor(
        authorizationContext,
        action,
        connection,
    ) {
        assertCommercialTransaction(connection);

        const actor =
            await authorizeClearanceAdministrator({
                authorizationContext,
                action,
            }, connection);

        requireCondition(
            Boolean(actor?.auditContext),
        );

        return Object.freeze({
            administratorId:
                normalizeDatabaseId(
                    actor.administratorId,
                ),

            auditContext:
                actor.auditContext,
        });
    }

    async function approve(
        authorizationContext,
        body,
    ) {
        assertEnabled();

        const input =
            validateClearanceApproval(body);

        return withCommercialTransaction(
            async connection => {
                const actor = await resolveActor(
                    authorizationContext,
                    CLEARANCE_ADMIN_ACTION.APPROVE,
                    connection,
                );

                const locked =
                    await lockClearanceApprovalTarget(
                        input,
                        connection,
                    );

                const existing =
                    await lockCurrentClearanceEvidence(
                        locked.target,
                        connection,
                    );

                /*
                 * Do not create ambiguous current approvals.
                 * Replacement requires an explicit revocation.
                 */
                requireCondition(existing.length === 0);

                requireCondition(
                    await verifyApprovalEvidence({
                        target: locked.target,
                        property: locked.property,
                        resource: locked.resource,

                        evidenceReference:
                            input.evidenceReference,

                        evidenceDigest:
                            input.evidenceDigest,

                        administratorId:
                            actor.administratorId,
                    }, connection) === true,
                );

                requireCondition(
                    await assertClearanceMutationProof({
                        authorizationContext,

                        administratorId:
                            actor.administratorId,

                        action:
                            CLEARANCE_ADMIN_ACTION.APPROVE,

                        resourceId:
                            input.resourceId,

                        resourceRowVersion:
                            input.resourceRowVersion,

                        proofToken:
                            input.proofToken,

                        intent: Object.freeze({
                            type: input.type,

                            evidenceReference:
                                input.evidenceReference,

                            evidenceDigest:
                                input.evidenceDigest,

                            validitySeconds:
                                input.validitySeconds,
                        }),
                    }, connection) === true,
                );

                const evidence =
                    await insertClearanceEvidence({
                        target: locked.target,

                        evidenceReference:
                            input.evidenceReference,

                        evidenceDigest:
                            input.evidenceDigest,

                        administratorId:
                            actor.administratorId,

                        validitySeconds:
                            input.validitySeconds,
                    }, connection);

                assertClearanceEvidenceBinding(
                    evidence,
                    locked.target,
                );

                await recordClearanceAudit({
                    actor,

                    evidenceId:
                        evidence.public_id,

                    action: 'approved',
                }, connection);

                return Object.freeze({
                    id: evidence.public_id,

                    type:
                        evidence.clearance_type,

                    resourceId:
                        locked.resource.public_id,

                    resourceRowVersion:
                        evidence.resource_row_version,

                    approvedAt:
                        evidence.approved_at,

                    expiresAt:
                        evidence.expires_at,

                    status: 'approved',
                });
            },
        );
    }

    async function revoke(
        authorizationContext,
        evidencePublicId,
        body,
    ) {
        assertEnabled();

        const publicId =
            normalizePublicId(evidencePublicId);

        const input =
            validateClearanceRevocation(body);

        return withCommercialTransaction(
            async connection => {
                const actor = await resolveActor(
                    authorizationContext,
                    CLEARANCE_ADMIN_ACTION.REVOKE,
                    connection,
                );

                const locked =
                    await lockClearanceRevocationTarget(
                        publicId,
                        connection,
                    );

                const evidence =
                    await lockClearanceEvidence(
                        publicId,
                        connection,
                    );

                requireCondition(
                    Boolean(evidence) &&
                    sameId(
                        evidence.id,
                        locked.evidenceId,
                    ) &&
                    sameId(
                        evidence.property_id,
                        locked.property.id,
                    ) &&
                    evidence.clearance_type ===
                        locked.target.type &&
                    evidence.revocation_id === null,
                );

                assertNullableId(
                    evidence.reservation_id,
                    locked.target.reservationId,
                );

                assertNullableId(
                    evidence.sale_id,
                    locked.target.saleId,
                );

                requireCondition(
                    await assertClearanceMutationProof({
                        authorizationContext,

                        administratorId:
                            actor.administratorId,

                        action:
                            CLEARANCE_ADMIN_ACTION.REVOKE,

                        resourceId:
                            locked.resource.public_id,

                        resourceRowVersion:
                            locked.resource.row_version,

                        proofToken:
                            input.proofToken,

                        intent: Object.freeze({
                            evidenceId: publicId,

                            reasonCode:
                                input.reasonCode,
                        }),
                    }, connection) === true,
                );

                const revocation =
                    await insertClearanceRevocation({
                        evidenceId:
                            evidence.id,

                        administratorId:
                            actor.administratorId,

                        reasonCode:
                            input.reasonCode,
                    }, connection);

                requireCondition(
                    revocation.affectedRows === 1,
                );

                await recordClearanceAudit({
                    actor,
                    evidenceId: publicId,
                    action: 'revoked',
                }, connection);

                return Object.freeze({
                    id: publicId,

                    revocationId:
                        revocation.publicId,

                    status: 'revoked',
                });
            },
        );
    }

    return Object.freeze({
        approve,
        revoke,
    });
}

export const CLEARANCE_ADMIN_CAPABILITIES =
    Object.freeze({
        explicitActivationGuard: true,
        approvalManagement: true,
        revocationManagement: true,
        transactionalResourceLocking: true,
        duplicateCurrentApprovalProtection: true,
        duplicateRevocationProtection: true,
        trustedActorDependencyRequired: true,
        mutationProofDependencyRequired: true,
        authoritativeEvidenceDependencyRequired: true,
        transactionalAudit: true,
        implicitApproval: false,
        activationReady: false,
    });
