import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizePublicId,
} from './commercial.policy.js';

import {
    CLEARANCE_LIMITS,
    normalizeClearanceType,
    normalizeEvidenceDigest,
    normalizeEvidenceReference,
    normalizeRevocationReason,
} from './sale.evidence.policy.js';

export function normalizeClearanceValiditySeconds(value) {
    if (
        !Number.isSafeInteger(value) ||
        value <= 0 ||
        value > CLEARANCE_LIMITS.maximumValiditySeconds
    ) {
        throw new AuthorizationError();
    }

    return value;
}

export const CLEARANCE_APPROVAL_INTENT_FIELDS =
    Object.freeze({
        type:
            normalizeClearanceType,

        evidenceReference:
            normalizeEvidenceReference,

        evidenceDigest:
            normalizeEvidenceDigest,

        validitySeconds:
            normalizeClearanceValiditySeconds,
    });

export const CLEARANCE_REVOCATION_INTENT_FIELDS =
    Object.freeze({
        evidenceId:
            normalizePublicId,

        reasonCode:
            normalizeRevocationReason,
    });

export const CLEARANCE_INTENT_CAPABILITIES =
    Object.freeze({
        exactEvidenceReferenceBinding: true,
        exactEvidenceDigestBinding: true,
        exactClearanceTypeBinding: true,
        boundedApprovalValidity: true,
        exactRevocationEvidenceBinding: true,
        normalizedRevocationReason: true,
        activationReady: false,
    });
