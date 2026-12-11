import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    normalizeEvidenceSourceRegistration,
    normalizeEvidenceSourceRevocation,
} from './sale.evidence.source.policy.js';

import {
    hashCommercialMutationIntent,
    equalProofHashes,
} from './commercial.proof.policy.js';

export const EVIDENCE_SOURCE_INTENT =
    Object.freeze({
        REGISTER: 'evidence_source.register',
        VERIFY: 'evidence_source.verify',
        REVOKE: 'evidence_source.revoke',
    });

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function normalizeRegistrationIntent(
    purpose,
    resourcePublicId,
    rawInput,
) {
    requireCondition(
        purpose === EVIDENCE_SOURCE_INTENT.REGISTER ||
        purpose === EVIDENCE_SOURCE_INTENT.VERIFY,
    );

    const input =
        normalizeEvidenceSourceRegistration(rawInput);

    const target = Object.freeze({
        type: input.target.type,

        propertyId:
            input.target.propertyId,

        reservationId:
            input.target.reservationId,

        saleId:
            input.target.saleId,

        resourceRowVersion:
            input.target.resourceRowVersion,
    });

    return Object.freeze({
        schemaVersion: 1,

        purpose,

        resourcePublicId:
            normalizePublicId(resourcePublicId),

        target,

        evidenceReference:
            input.evidenceReference,

        documentVersionId:
            input.documentVersionId,

        evidenceDigest:
            input.evidenceDigest,

        authorityReference:
            input.authorityReference,

        verificationMethod:
            input.verificationMethod,

        registeredByAdministratorId:
            input.registeredByAdministratorId,

        verifiedByAdministratorId:
            input.verifiedByAdministratorId,

        validitySeconds:
            input.validitySeconds,
    });
}

export function createEvidenceSourceRegistrationIntent(
    resourcePublicId,
    input,
) {
    return normalizeRegistrationIntent(
        EVIDENCE_SOURCE_INTENT.REGISTER,
        resourcePublicId,
        input,
    );
}

export function createEvidenceSourceVerificationIntent(
    resourcePublicId,
    input,
) {
    return normalizeRegistrationIntent(
        EVIDENCE_SOURCE_INTENT.VERIFY,
        resourcePublicId,
        input,
    );
}

export function createEvidenceSourceRevocationIntent({
    sourcePublicId,
    resourcePublicId,
    resourceRowVersion,
    input,
} = {}) {
    const normalized =
        normalizeEvidenceSourceRevocation(input);

    return Object.freeze({
        schemaVersion: 1,

        purpose:
            EVIDENCE_SOURCE_INTENT.REVOKE,

        sourcePublicId:
            normalizePublicId(sourcePublicId),

        resourcePublicId:
            normalizePublicId(resourcePublicId),

        resourceRowVersion:
            normalizeDatabaseId(resourceRowVersion),

        sourceId:
            normalized.sourceId,

        administratorId:
            normalized.administratorId,

        reasonCode:
            normalized.reasonCode,
    });
}

export function assertEvidenceSourceIntentActor(
    intent,
    administratorId,
) {
    const actorId =
        normalizeDatabaseId(administratorId);

    requireCondition(Boolean(intent));

    switch (intent.purpose) {
        case EVIDENCE_SOURCE_INTENT.REGISTER:
            requireCondition(
                actorId ===
                    intent.registeredByAdministratorId &&
                actorId !==
                    intent.verifiedByAdministratorId,
            );
            break;

        case EVIDENCE_SOURCE_INTENT.VERIFY:
            requireCondition(
                actorId ===
                    intent.verifiedByAdministratorId &&
                actorId !==
                    intent.registeredByAdministratorId,
            );
            break;

        case EVIDENCE_SOURCE_INTENT.REVOKE:
            requireCondition(
                actorId === intent.administratorId,
            );
            break;

        default:
            throw new AuthorizationError();
    }

    return true;
}

export function assertMatchingEvidenceRegistrationIntents(
    registration,
    verification,
) {
    requireCondition(
        registration?.purpose ===
            EVIDENCE_SOURCE_INTENT.REGISTER &&
        verification?.purpose ===
            EVIDENCE_SOURCE_INTENT.VERIFY,
    );

    const registrationHash =
        hashCommercialMutationIntent({
            ...registration,
            purpose: EVIDENCE_SOURCE_INTENT.REGISTER,
        });

    const verificationHash =
        hashCommercialMutationIntent({
            ...verification,
            purpose: EVIDENCE_SOURCE_INTENT.REGISTER,
        });

    requireCondition(
        equalProofHashes(
            registrationHash,
            verificationHash,
        ),
    );

    requireCondition(
        normalizeDatabaseId(
            registration.registeredByAdministratorId,
        ) !==
        normalizeDatabaseId(
            registration.verifiedByAdministratorId,
        ),
    );

    return true;
}

export const EVIDENCE_SOURCE_INTENT_CAPABILITIES =
    Object.freeze({
        distinctRegistrationIntent: true,
        distinctVerificationIntent: true,
        distinctRevocationIntent: true,
        exactDocumentVersionBinding: true,
        exactResourceVersionBinding: true,
        evidenceDigestBinding: true,
        authorityReferenceBinding: true,
        independentAdministratorBinding: true,
        canonicalIntentHashing: true,
        administratorAuthenticationPerformedHere: false,
        proofConsumptionPerformedHere: false,
        centralOperationRegistration: false,
        directHttpExposure: false,
        activationReady: false,
    });