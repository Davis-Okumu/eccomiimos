import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    CLEARANCE_LIMITS,
    normalizeClearanceType,
    normalizeEvidenceDigest,
    normalizeEvidenceReference,
    normalizeRevocationReason,
} from './sale.evidence.policy.js';

function assertShape(input, allowed, required) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new BadRequestError(
            'Invalid clearance request.',
        );
    }

    for (const key of Object.keys(input)) {
        if (!allowed.includes(key)) {
            throw new BadRequestError(
                'Unexpected clearance request field.',
            );
        }
    }

    for (const key of required) {
        if (!Object.hasOwn(input, key)) {
            throw new BadRequestError(
                'Required clearance field missing.',
            );
        }
    }
}

function normalizeProofToken(value) {
    if (
        typeof value !== 'string' ||
        value.length < 32 ||
        value.length > 512 ||
        !/^[A-Za-z0-9._~-]+$/.test(value)
    ) {
        throw new BadRequestError(
            'Valid authorization proof required.',
        );
    }

    return value;
}

export function validateClearanceApproval(input) {
    const fields = [
        'type',
        'resourceId',
        'resourceRowVersion',
        'evidenceReference',
        'evidenceDigest',
        'validitySeconds',
        'proofToken',
    ];

    assertShape(input, fields, fields);

    if (
        !Number.isSafeInteger(input.validitySeconds) ||
        input.validitySeconds <= 0 ||
        input.validitySeconds >
            CLEARANCE_LIMITS.maximumValiditySeconds
    ) {
        throw new BadRequestError(
            'Invalid clearance validity period.',
        );
    }

    return Object.freeze({
        type: normalizeClearanceType(input.type),

        resourceId:
            normalizePublicId(input.resourceId),

        resourceRowVersion:
            normalizeDatabaseId(
                input.resourceRowVersion,
            ),

        evidenceReference:
            normalizeEvidenceReference(
                input.evidenceReference,
            ),

        evidenceDigest:
            normalizeEvidenceDigest(
                input.evidenceDigest,
            ),

        validitySeconds:
            input.validitySeconds,

        proofToken:
            normalizeProofToken(input.proofToken),
    });
}

export function validateClearanceRevocation(input) {
    const fields = [
        'reasonCode',
        'proofToken',
    ];

    assertShape(input, fields, fields);

    return Object.freeze({
        reasonCode:
            normalizeRevocationReason(
                input.reasonCode,
            ),

        proofToken:
            normalizeProofToken(input.proofToken),
    });
}

export const CLEARANCE_ADMIN_VALIDATION_CAPABILITIES =
    Object.freeze({
        strictRequestFields: true,
        publicResourceIdentifiers: true,
        exactResourceVersions: true,
        boundedValidity: true,
        evidenceDigestRequired: true,
        authorizationProofRequired: true,
        clientSuppliedAdministratorId: false,
        activationReady: false,
    });
