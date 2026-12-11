import {
    createHash,
    timingSafeEqual,
} from 'node:crypto';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    CLEARANCE_TYPE,
    normalizeClearanceTarget,
    normalizeEvidenceReference,
    normalizeEvidenceDigest,
    assertClearanceEvidenceBinding,
} from './sale.evidence.policy.js';

export const AUTHORITATIVE_EVIDENCE_LIMITS =
    Object.freeze({
        maximumDocumentBytes: 25 * 1024 * 1024,
    });

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(
            `${name} is required.`,
        );
    }

    return value;
}

function assertMatchingTarget(actual, expected) {
    const normalized =
        normalizeClearanceTarget(actual);

    for (const key of Object.keys(expected)) {
        requireCondition(
            normalized[key] === expected[key],
        );
    }
}

function digestMatches(bytes, expectedDigest) {
    requireCondition(
        Buffer.isBuffer(bytes) &&
        bytes.length > 0 &&
        bytes.length <=
            AUTHORITATIVE_EVIDENCE_LIMITS
                .maximumDocumentBytes,
    );

    const actual = createHash('sha256')
        .update(bytes)
        .digest();

    const expected = Buffer.from(
        normalizeEvidenceDigest(expectedDigest),
        'hex',
    );

    return timingSafeEqual(actual, expected);
}

/*
 * The source resolver must use trusted internal
 * storage or a verified evidence registry.
 *
 * It must not interpret the reference as an
 * arbitrary filesystem path or remote URL.
 *
 * The domain verifiers must independently establish
 * legal or financial validity. A matching document
 * digest alone is insufficient.
 */
export function createAuthoritativeEvidenceVerification({
    resolveEvidenceSource,

    verifyReservationDocumentation,

    verifyLegalDocumentation,

    verifyFinancialReconciliation,

    verifyOwnershipDocumentation,
} = {}) {
    requireFunction(
        resolveEvidenceSource,
        'resolveEvidenceSource',
    );

    const verifiers = new Map([
        [
            CLEARANCE_TYPE.RESERVATION_CONVERSION,
            requireFunction(
                verifyReservationDocumentation,
                'verifyReservationDocumentation',
            ),
        ],

        [
            CLEARANCE_TYPE.LEGAL_COMPLETION,
            requireFunction(
                verifyLegalDocumentation,
                'verifyLegalDocumentation',
            ),
        ],

        [
            CLEARANCE_TYPE.FINANCIAL_CANCELLATION,
            requireFunction(
                verifyFinancialReconciliation,
                'verifyFinancialReconciliation',
            ),
        ],

        [
            CLEARANCE_TYPE.OWNERSHIP_TRANSFER,
            requireFunction(
                verifyOwnershipDocumentation,
                'verifyOwnershipDocumentation',
            ),
        ],
    ]);

    async function verify({
        phase,
        target: rawTarget,
        evidenceReference,
        evidenceDigest,
        administratorId,
        commercialContext,
    }, connection) {
        assertCommercialTransaction(connection);

        requireCondition(
            phase === 'approval' ||
            phase === 'execution',
        );

        const target =
            normalizeClearanceTarget(rawTarget);

        const reference =
            normalizeEvidenceReference(
                evidenceReference,
            );

        const digest =
            normalizeEvidenceDigest(
                evidenceDigest,
            );

        const actorId =
            normalizeDatabaseId(administratorId);

        requireCondition(
            Boolean(commercialContext),
        );

        const source =
            await resolveEvidenceSource(
                Object.freeze({
                    reference,
                    target,
                    phase,
                }),
                connection,
            );

        requireCondition(
            Boolean(source) &&
            source.reference === reference &&
            source.current === true &&
            source.revoked === false &&
            source.authoritative === true,
        );

        assertMatchingTarget(
            source.target,
            target,
        );

        requireCondition(
            Buffer.isBuffer(source.bytes) &&
            source.bytes.length > 0 &&
            source.bytes.length <=
                AUTHORITATIVE_EVIDENCE_LIMITS
                    .maximumDocumentBytes,
        );

        const bytes = Buffer.from(source.bytes);

        try {
            requireCondition(
                digestMatches(bytes, digest),
            );

            const verifier =
                verifiers.get(target.type);

            requireCondition(
                typeof verifier === 'function',
            );

            const verified =
                await verifier(
                    Object.freeze({
                        phase,
                        target,
                        administratorId: actorId,
                        evidenceReference: reference,
                        evidenceDigest: digest,
                        documentBytes: bytes,
                        commercialContext,
                    }),
                    connection,
                );

            requireCondition(verified === true);

            // Reject accidental document mutation by
            // an internal verification adapter.
            requireCondition(
                digestMatches(bytes, digest),
            );

            return true;
        } finally {
            bytes.fill(0);
        }
    }

    async function verifyApprovalEvidence(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            Boolean(
                input?.property &&
                input?.resource &&
                input?.target,
            ),
        );

        const target =
            normalizeClearanceTarget(input.target);

        requireCondition(
            normalizeDatabaseId(
                input.property.id,
            ) === target.propertyId &&
            normalizeDatabaseId(
                input.resource.property_id,
            ) === target.propertyId &&
            normalizeDatabaseId(
                input.resource.id,
            ) === (
                target.reservationId ??
                target.saleId
            ) &&
            normalizeDatabaseId(
                input.resource.row_version,
            ) === target.resourceRowVersion,
        );

        return verify({
            phase: 'approval',
            target,

            evidenceReference:
                input.evidenceReference,

            evidenceDigest:
                input.evidenceDigest,

            administratorId:
                input.administratorId,

            commercialContext:
                Object.freeze({
                    property: input.property,
                    resource: input.resource,
                }),
        }, connection);
    }

    async function verifyAuthoritativeEvidence(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            Boolean(
                input?.evidence &&
                input?.target &&
                input?.commercialContext,
            ),
        );

        assertClearanceEvidenceBinding(
            input.evidence,
            input.target,
            input.administratorId,
        );

        return verify({
            phase: 'execution',

            target:
                input.target,

            evidenceReference:
                input.evidence.evidence_reference,

            evidenceDigest:
                input.evidence.evidence_digest,

            administratorId:
                input.administratorId,

            commercialContext:
                input.commercialContext,
        }, connection);
    }

    return Object.freeze({
        verifyApprovalEvidence,
        verifyAuthoritativeEvidence,
    });
}

export const AUTHORITATIVE_EVIDENCE_CAPABILITIES =
    Object.freeze({
        sharedApprovalAndExecutionVerification: true,
        exactResourceVersionBinding: true,
        trustedSourceResolutionRequired: true,
        sha256DocumentIntegrity: true,
        constantTimeDigestComparison: true,
        documentSizeLimit: true,
        domainSpecificVerificationRequired: true,
        independentExecutionApproval: true,
        revokedSourceRejected: true,
        expiredSourceRejectedByResolver: true,
        arbitraryFilesystemResolution: false,
        arbitraryRemoteFetching: false,
        automaticLegalAuthentication: false,
        concreteSourceResolverInstalled: false,
        activationReady: false,
    });
