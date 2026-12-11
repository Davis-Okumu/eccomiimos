import {
    queryOne,
} from '../../database/index.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    normalizeEvidenceReference,
} from './sale.evidence.policy.js';

export async function lockAuthoritativeEvidenceSource(
    reference,
    connection,
) {
    assertCommercialTransaction(connection);

    const normalizedReference =
        normalizeEvidenceReference(reference);

    const source = await queryOne(
        `SELECT
            CAST(s.id AS CHAR) AS id,
            s.public_id,
            s.evidence_reference,
            CAST(s.property_id AS CHAR) AS property_id,
            CAST(s.reservation_id AS CHAR) AS reservation_id,
            CAST(s.sale_id AS CHAR) AS sale_id,
            s.clearance_type,
            CAST(s.resource_row_version AS CHAR)
                AS resource_row_version,
            CAST(s.document_version_id AS CHAR)
                AS document_version_id,
            s.evidence_digest,
            s.authority_reference,
            s.verification_method,
            CAST(s.registered_by_admin_id AS CHAR)
                AS registered_by_admin_id,
            CAST(s.verified_by_admin_id AS CHAR)
                AS verified_by_admin_id,
            s.verified_at,
            s.expires_at
         FROM commercial_evidence_sources s
         WHERE s.evidence_reference = ?
           AND s.verified_at <= UTC_TIMESTAMP(6)
           AND s.expires_at > UTC_TIMESTAMP(6)
         FOR UPDATE`,
        [normalizedReference],
        connection,
    );

    if (!source) {
        return null;
    }

    const revocation = await queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM commercial_evidence_source_revocations
         WHERE source_id = ?
         FOR UPDATE`,
        [source.id],
        connection,
    );

    if (revocation) {
        return null;
    }

    return source;
}

export async function lockEvidenceDocumentVersion(
    documentVersionId,
    connection,
) {
    assertCommercialTransaction(connection);

    return queryOne(
        `SELECT
            CAST(d.id AS CHAR) AS document_id,
            d.public_id AS document_public_id,
            CAST(d.property_id AS CHAR) AS property_id,
            CAST(d.client_id AS CHAR) AS client_id,
            d.document_type,
            d.visibility AS document_visibility,
            d.status AS document_status,
            d.archived_at AS document_archived_at,
            d.current_version_number,
            d.expiry_date,

            CAST(v.id AS CHAR) AS document_version_id,
            v.version_number,
            CAST(v.uploaded_by_admin_id AS CHAR)
                AS version_uploaded_by_admin_id,
            CAST(v.uploaded_by_client_id AS CHAR)
                AS version_uploaded_by_client_id,

            CAST(m.id AS CHAR) AS media_id,
            m.public_id AS media_public_id,
            m.storage_provider,
            m.storage_key,
            m.mime_type,
            CAST(m.size_bytes AS CHAR) AS size_bytes,
            m.checksum,
            m.visibility AS media_visibility,
            m.status AS media_status,
            m.archived_at AS media_archived_at,
            CAST(m.uploaded_by_admin_id AS CHAR)
                AS media_uploaded_by_admin_id,
            CAST(m.uploaded_by_client_id AS CHAR)
                AS media_uploaded_by_client_id

         FROM document_versions v

         INNER JOIN documents d
             ON d.id = v.document_id

         INNER JOIN media m
             ON m.id = v.media_id

         WHERE v.id = ?
           AND d.archived_at IS NULL
           AND m.archived_at IS NULL
           AND (
               d.expiry_date IS NULL
               OR d.expiry_date >= UTC_DATE()
           )
         FOR UPDATE`,
        [documentVersionId],
        connection,
    );
}

export const EVIDENCE_SOURCE_REPOSITORY_CAPABILITIES =
    Object.freeze({
        transactionalSourceLookup: true,
        sourceExpiryValidation: true,
        sourceRevocationValidation: true,
        documentVersionLookup: true,
        existingMediaInfrastructure: true,
        automaticSourceRegistration: false,
        activationReady: false,
    });
