import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

export const CLEARANCE_TYPE = Object.freeze({
    RESERVATION_CONVERSION:
        'reservation_conversion',

    LEGAL_COMPLETION:
        'legal_completion',

    FINANCIAL_CANCELLATION:
        'financial_cancellation',

    OWNERSHIP_TRANSFER:
        'ownership_transfer',
});

export const CLEARANCE_LIMITS = Object.freeze({
    maximumValiditySeconds: 604800,
    maximumReferenceLength: 190,
    maximumReasonLength: 64,
    maximumMatchingEvidence: 100,
});

const TYPES = new Set(
    Object.values(CLEARANCE_TYPE),
);

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

export function normalizeClearanceType(value) {
    requireCondition(TYPES.has(value));

    return value;
}

export function normalizeEvidenceDigest(value) {
    requireCondition(
        typeof value === 'string' &&
        /^[a-f0-9]{64}$/i.test(value),
    );

    return value.toLowerCase();
}

export function normalizeEvidenceReference(value) {
    requireCondition(
        typeof value === 'string' &&
        /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,189}$/
            .test(value),
    );

    return value;
}

export function normalizeRevocationReason(value) {
    requireCondition(
        typeof value === 'string' &&
        /^[A-Z][A-Z0-9_]{0,63}$/.test(value),
    );

    return value;
}

export function normalizeClearanceTarget({
    type,
    propertyId,
    reservationId = null,
    saleId = null,
    resourceRowVersion,
} = {}) {
    const clearanceType =
        normalizeClearanceType(type);

    const conversion =
        clearanceType ===
            CLEARANCE_TYPE.RESERVATION_CONVERSION;

    requireCondition(
        conversion
            ? (
                reservationId !== null &&
                saleId === null
            )
            : (
                reservationId === null &&
                saleId !== null
            ),
    );

    return Object.freeze({
        type: clearanceType,

        propertyId:
            normalizeDatabaseId(propertyId),

        reservationId:
            reservationId === null
                ? null
                : normalizeDatabaseId(
                    reservationId,
                ),

        saleId:
            saleId === null
                ? null
                : normalizeDatabaseId(saleId),

        resourceRowVersion:
            normalizeDatabaseId(
                resourceRowVersion,
            ),
    });
}

export function normalizeClearanceApproval({
    target,
    evidenceReference,
    evidenceDigest,
    administratorId,
    validitySeconds,
} = {}) {
    requireCondition(
        Number.isSafeInteger(validitySeconds) &&
        validitySeconds > 0 &&
        validitySeconds <=
            CLEARANCE_LIMITS.maximumValiditySeconds,
    );

    return Object.freeze({
        target:
            normalizeClearanceTarget(target),

        evidenceReference:
            normalizeEvidenceReference(
                evidenceReference,
            ),

        evidenceDigest:
            normalizeEvidenceDigest(
                evidenceDigest,
            ),

        administratorId:
            normalizeDatabaseId(
                administratorId,
            ),

        validitySeconds,
    });
}

export function assertClearanceEvidenceBinding(
    evidence,
    target,
    executingAdministratorId = null,
) {
    const expected =
        normalizeClearanceTarget(target);

    requireCondition(Boolean(evidence));

    normalizePublicId(evidence.public_id);

    const actual =
        normalizeClearanceTarget({
            type: evidence.clearance_type,

            propertyId:
                evidence.property_id,

            reservationId:
                evidence.reservation_id,

            saleId:
                evidence.sale_id,

            resourceRowVersion:
                evidence.resource_row_version,
        });

    for (const key of Object.keys(expected)) {
        requireCondition(
            actual[key] === expected[key],
        );
    }

    requireCondition(
        Number(evidence.is_current) === 1 &&
        evidence.revocation_id === null,
    );

    normalizeEvidenceDigest(
        evidence.evidence_digest,
    );

    normalizeEvidenceReference(
        evidence.evidence_reference,
    );

    const approver =
        normalizeDatabaseId(
            evidence.approved_by_admin_id,
        );

    if (executingAdministratorId !== null) {
        requireCondition(
            approver !== normalizeDatabaseId(
                executingAdministratorId,
            ),
        );
    }

    return true;
}

export const SALE_EVIDENCE_POLICY_CAPABILITIES =
    Object.freeze({
        explicitClearanceTypes: true,
        resourceVersionBinding: true,
        evidenceDigestValidation: true,
        expirationRequired: true,
        revocationAware: true,
        separationOfDutiesSupported: true,
        arbitraryClearanceTypes: false,
        activationReady: false,
    });
