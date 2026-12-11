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
    normalizeClearanceTarget,
    normalizeEvidenceReference,
    normalizeEvidenceDigest,
} from './sale.evidence.policy.js';

import {
    AUTHORITATIVE_EVIDENCE_LIMITS,
} from './sale.evidence.authority.js';

import {
    lockAuthoritativeEvidenceSource,
    lockEvidenceDocumentVersion,
} from './sale.evidence.source.repository.js';

import {
    validateFileBuffer,
} from '../../utils/file.utils.js';

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function sameId(left, right) {
    if (left == null || right == null) {
        return left === right;
    }

    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

function sameDigest(left, right) {
    return timingSafeEqual(
        Buffer.from(normalizeEvidenceDigest(left), 'hex'),
        Buffer.from(normalizeEvidenceDigest(right), 'hex'),
    );
}

function buildSourceTarget(source) {
    return normalizeClearanceTarget({
        type: source.clearance_type,

        propertyId:
            source.property_id,

        reservationId:
            source.reservation_id,

        saleId:
            source.sale_id,

        resourceRowVersion:
            source.resource_row_version,
    });
}

function assertMatchingTarget(source, target) {
    const actual = buildSourceTarget(source);

    for (const key of Object.keys(target)) {
        requireCondition(actual[key] === target[key]);
    }
}

function assertDocumentEligibility(document, source) {
    requireCondition(Boolean(document));

    requireCondition(
        sameId(
            document.document_version_id,
            source.document_version_id,
        ) &&
        sameId(
            document.property_id,
            source.property_id,
        ),
    );

    requireCondition(
        document.document_visibility === 'private' &&
        document.media_visibility === 'private' &&
        document.media_status === 'active' &&
        document.document_archived_at === null &&
        document.media_archived_at === null,
    );

    requireCondition(
        String(document.current_version_number) ===
        String(document.version_number),
    );

    requireCondition(
        document.version_uploaded_by_admin_id != null &&
        document.media_uploaded_by_admin_id != null &&
        document.version_uploaded_by_client_id === null &&
        document.media_uploaded_by_client_id === null,
    );

    requireCondition(
        document.mime_type === 'application/pdf',
    );

    requireCondition(
        typeof document.size_bytes === 'string' &&
        /^[1-9][0-9]{0,19}$/.test(document.size_bytes),
    );

    requireCondition(
        BigInt(document.size_bytes) <= BigInt(
            AUTHORITATIVE_EVIDENCE_LIMITS.maximumDocumentBytes,
        ),
    );

    requireCondition(
        sameDigest(
            document.checksum,
            source.evidence_digest,
        ),
    );
}

/*
 * The storage reader is a trusted internal dependency.
 *
 * It must enforce its own provider allowlist, private
 * storage boundary, maximum read size and object
 * identity validation.
 *
 * The evidence reference is never a filesystem path
 * or remote URL.
 */
export function createEvidenceSourceResolver({
    readPrivateMedia,
    assertRegisteredAuthority,
    assertDocumentApproval,
} = {}) {
    for (const dependency of [
        readPrivateMedia,
        assertRegisteredAuthority,
        assertDocumentApproval,
    ]) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                'Trusted evidence source dependencies required.',
            );
        }
    }

    return async function resolveEvidenceSource(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            input?.phase === 'approval' ||
            input?.phase === 'execution',
        );

        const target =
            normalizeClearanceTarget(input.target);

        const reference =
            normalizeEvidenceReference(input.reference);

        const source =
            await lockAuthoritativeEvidenceSource(
                reference,
                connection,
            );

        requireCondition(Boolean(source));

        requireCondition(
            source.evidence_reference === reference,
        );

        assertMatchingTarget(source, target);

        requireCondition(
            !sameId(
                source.registered_by_admin_id,
                source.verified_by_admin_id,
            ),
        );

        const document =
            await lockEvidenceDocumentVersion(
                source.document_version_id,
                connection,
            );

        assertDocumentEligibility(document, source);

        requireCondition(
            await assertDocumentApproval({
                source,
                document,
                target,
                phase: input.phase,
            }, connection) === true,
        );

        requireCondition(
            await assertRegisteredAuthority({
                source,
                document,
                target,
                phase: input.phase,
            }, connection) === true,
        );

        const bytes = await readPrivateMedia(
            Object.freeze({
                mediaId: document.media_public_id,
                provider: document.storage_provider,
                storageKey: document.storage_key,

                expectedSize:
                    Number(document.size_bytes),

                maximumBytes:
                    AUTHORITATIVE_EVIDENCE_LIMITS
                        .maximumDocumentBytes,

                expectedDigest:
                    source.evidence_digest,
            }),
        );

        requireCondition(Buffer.isBuffer(bytes));

        try {
            requireCondition(
                bytes.length === Number(document.size_bytes),
            );

            await validateFileBuffer(bytes, {
                allowedMimeTypes: ['application/pdf'],

                maximumBytes:
                    AUTHORITATIVE_EVIDENCE_LIMITS
                        .maximumDocumentBytes,
            });

            const digest = createHash('sha256')
                .update(bytes)
                .digest('hex');

            requireCondition(
                sameDigest(
                    digest,
                    source.evidence_digest,
                ),
            );

            return Object.freeze({
                reference,
                target,
                current: true,
                revoked: false,
                authoritative: true,
                bytes,
            });
        } catch (error) {
            bytes.fill(0);
            throw error;
        }
    };
}

export const EVIDENCE_SOURCE_RESOLVER_CAPABILITIES =
    Object.freeze({
        existingDocumentVersionBinding: true,
        exactCommercialTargetBinding: true,
        currentDocumentVersionRequired: true,
        privateMediaRequired: true,
        administratorUploadedMediaRequired: true,
        independentSourceVerificationRequired: true,
        registeredAuthorityValidationRequired: true,
        documentApprovalRequired: true,
        pdfContentDetection: true,
        mediaChecksumValidation: true,
        sourceDigestValidation: true,
        arbitraryPathResolution: false,
        arbitraryRemoteFetching: false,
        concreteStorageReaderInstalled: false,
        activationReady: false,
    });
