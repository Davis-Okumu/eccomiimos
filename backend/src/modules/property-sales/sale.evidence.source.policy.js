import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    CLEARANCE_LIMITS,
    CLEARANCE_TYPE,
    normalizeClearanceTarget,
    normalizeEvidenceDigest,
    normalizeEvidenceReference,
    normalizeRevocationReason,
} from './sale.evidence.policy.js';

export const EVIDENCE_VERIFICATION_METHOD =
    Object.freeze({
        MANUAL_AUTHORITY_REVIEW:
            'manual_authority_review',

        VERIFIED_EXTERNAL_RECORD:
            'verified_external_record',

        VERIFIED_DIGITAL_SIGNATURE:
            'verified_digital_signature',

        FINANCIAL_RECONCILIATION:
            'financial_reconciliation',
    });

const METHODS = new Set(
    Object.values(EVIDENCE_VERIFICATION_METHOD),
);

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

export function normalizeEvidenceSourceRegistration({
    target,
    evidenceReference,
    documentVersionId,
    evidenceDigest,
    authorityReference,
    verificationMethod,
    registeredByAdministratorId,
    verifiedByAdministratorId,
    validitySeconds,
} = {}) {
    const normalizedTarget =
        normalizeClearanceTarget(target);

    const registrar =
        normalizeDatabaseId(
            registeredByAdministratorId,
        );

    const verifier =
        normalizeDatabaseId(
            verifiedByAdministratorId,
        );

    requireCondition(registrar !== verifier);

    requireCondition(
        METHODS.has(verificationMethod),
    );

    requireCondition(
        typeof authorityReference === 'string' &&
        /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,189}$/
            .test(authorityReference),
    );

    requireCondition(
        Number.isSafeInteger(validitySeconds) &&
        validitySeconds > 0 &&
        validitySeconds <=
            CLEARANCE_LIMITS.maximumValiditySeconds,
    );

    if (
        normalizedTarget.type ===
        CLEARANCE_TYPE.FINANCIAL_CANCELLATION
    ) {
        requireCondition(
            verificationMethod ===
                EVIDENCE_VERIFICATION_METHOD
                    .FINANCIAL_RECONCILIATION,
        );
    } else {
        requireCondition(
            verificationMethod !==
                EVIDENCE_VERIFICATION_METHOD
                    .FINANCIAL_RECONCILIATION,
        );
    }

    return Object.freeze({
        target: normalizedTarget,

        evidenceReference:
            normalizeEvidenceReference(
                evidenceReference,
            ),

        documentVersionId:
            normalizeDatabaseId(
                documentVersionId,
            ),

        evidenceDigest:
            normalizeEvidenceDigest(
                evidenceDigest,
            ),

        authorityReference,
        verificationMethod,

        registeredByAdministratorId: registrar,

        verifiedByAdministratorId: verifier,

        validitySeconds,
    });
}

export function normalizeEvidenceSourceRevocation({
    sourceId,
    administratorId,
    reasonCode,
} = {}) {
    return Object.freeze({
        sourceId:
            normalizeDatabaseId(sourceId),

        administratorId:
            normalizeDatabaseId(administratorId),

        reasonCode:
            normalizeRevocationReason(reasonCode),
    });
}

export const EVIDENCE_SOURCE_POLICY_CAPABILITIES =
    Object.freeze({
        explicitVerificationMethods: true,
        independentAdministratorIdentities: true,
        boundedValidity: true,
        financialCancellationMethodRestriction: true,
        normalizedResourceBinding: true,
        normalizedRevocationReason: true,
        identityAuthenticationPerformedHere: false,
        activationReady: false,
    });
