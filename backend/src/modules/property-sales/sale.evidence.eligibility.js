import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    hashCommercialMutationIntent,
} from './commercial.proof.policy.js';

import {
    normalizeClearanceProofIntent,
} from './sale.evidence.proof-intent.js';

import {
    lockClearanceApprovalTarget,
    lockClearanceRevocationTarget,
} from './sale.evidence.target.repository.js';

import {
    lockClearanceEvidence,
    lockCurrentClearanceEvidence,
} from './sale.evidence.repository.js';

import {
    lockCommercialEligibilityUnit,
} from './commercial.eligibility.repository.js';

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function sameId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

function sameNullableId(left, right) {
    if (left == null || right == null) {
        return left == null && right == null;
    }

    return sameId(left, right);
}

function assertResourceBinding(locked, target) {
    requireCondition(
        Boolean(locked?.property) &&
        Boolean(locked?.resource),
    );

    requireCondition(
        sameId(
            locked.property.id,
            locked.resource.property_id,
        ),
    );

    requireCondition(
        normalizePublicId(
            locked.resource.public_id,
        ) === normalizePublicId(target.resourceId),
    );

    requireCondition(
        sameId(
            locked.resource.row_version,
            target.resourceVersion,
        ),
    );

    normalizeDatabaseId(
        locked.resource.client_id,
    );
}

async function assertApprovalInventory(
    locked,
    connection,
) {
    const { property, resource } = locked;

    requireCondition(
        property.archived_at === null &&
        property.listing_type === 'sale' &&
        property.currency === resource.currency,
    );

    if (resource.property_unit_id == null) {
        requireCondition(
            property.status === 'reserved',
        );

        return;
    }

    requireCondition(
        property.status === 'available',
    );

    const unit =
        await lockCommercialEligibilityUnit(
            property.id,
            resource.property_unit_id,
            connection,
        );

    requireCondition(
        Boolean(unit) &&
        unit.status === 'reserved' &&
        unit.currency === resource.currency &&
        sameId(unit.property_id, property.id) &&
        sameId(unit.id, resource.property_unit_id),
    );
}

export async function assertClearanceTargetEligibility({
    target,
    intent,
}, connection) {
    assertCommercialTransaction(connection);

    requireCondition(Boolean(target));

    const canonical =
        normalizeClearanceProofIntent(
            target.operation,
            intent,
        );

    requireCondition(
        hashCommercialMutationIntent(canonical) ===
        target.intentHash,
    );

    if (target.operation === OP.CLEARANCE_APPROVE) {
        const locked =
            await lockClearanceApprovalTarget({
                type: canonical.type,

                resourceId:
                    target.resourceId,

                resourceRowVersion:
                    target.resourceVersion,
            }, connection);

        assertResourceBinding(
            locked,
            target,
        );

        await assertApprovalInventory(
            locked,
            connection,
        );

        const existing =
            await lockCurrentClearanceEvidence(
                locked.target,
                connection,
            );

        requireCondition(
            Array.isArray(existing) &&
            existing.length === 0,
        );

        return true;
    }

    if (target.operation === OP.CLEARANCE_REVOKE) {
        const locked =
            await lockClearanceRevocationTarget(
                canonical.evidenceId,
                connection,
            );

        assertResourceBinding(
            locked,
            target,
        );

        const evidence =
            await lockClearanceEvidence(
                canonical.evidenceId,
                connection,
            );

        requireCondition(
            Boolean(evidence) &&
            sameId(evidence.id, locked.evidenceId) &&
            normalizePublicId(evidence.public_id) ===
                canonical.evidenceId &&
            sameId(
                evidence.property_id,
                locked.property.id,
            ) &&
            evidence.clearance_type ===
                locked.target.type &&
            evidence.revocation_id === null &&
            sameNullableId(
                evidence.reservation_id,
                locked.target.reservationId,
            ) &&
            sameNullableId(
                evidence.sale_id,
                locked.target.saleId,
            ),
        );

        /*
         * Revocation deliberately does not require the
         * original resource to remain pending, reserved
         * or unarchived.
         *
         * Revocation invalidates evidence; it does not
         * reverse an already completed commercial sale.
         */

        return true;
    }

    throw new AuthorizationError();
}

export const CLEARANCE_ELIGIBILITY_CAPABILITIES =
    Object.freeze({
        canonicalIntentHashBinding: true,
        exactResourceIdentity: true,
        exactResourceVersion: true,
        propertyFirstLocking: true,
        approvalInventoryValidation: true,
        duplicateApprovalProtection: true,
        exactRevocationEvidenceBinding: true,
        duplicateRevocationProtection: true,
        historicalEvidenceRevocation: true,
        automaticSaleReversal: false,
        authoritativeEvidenceVerification: false,
        activationReady: false,
    });
