import {
    randomUUID,
} from 'node:crypto';

import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    normalizePublicId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    normalizeEvidenceSourceRegistration,
    normalizeEvidenceSourceRevocation,
} from './sale.evidence.source.policy.js';

function assertMutation(result) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            'Evidence source persistence failed.',
        );
    }
}

export async function lockEvidenceSourceByPublicId(
    publicId,
    connection,
) {
    assertCommercialTransaction(connection);

    const source = await queryOne(
        `SELECT
            CAST(s.id AS CHAR) AS id,
            s.public_id,
            s.evidence_reference,
            CAST(s.property_id AS CHAR) AS property_id,
            CAST(s.reservation_id AS CHAR)
                AS reservation_id,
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
         WHERE s.public_id = ?
         FOR UPDATE`,
        [normalizePublicId(publicId)],
        connection,
    );

    if (!source) {
        return null;
    }

    const revocation = await queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            revoked_at,
            reason_code
         FROM commercial_evidence_source_revocations
         WHERE source_id = ?
         FOR UPDATE`,
        [source.id],
        connection,
    );

    return Object.freeze({
        ...source,

        revocationId:
            revocation?.public_id ?? null,

        revokedAt:
            revocation?.revoked_at ?? null,
    });
}

/*
 * Internal persistence primitive only.
 *
 * The caller must authenticate both administrators,
 * verify their independent approvals, lock the
 * commercial target and document version, verify
 * authority evidence, and record transactional audit.
 */
export async function insertEvidenceSource(
    rawInput,
    connection,
) {
    assertCommercialTransaction(connection);

    const input =
        normalizeEvidenceSourceRegistration(
            rawInput,
        );

    const target = input.target;
    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO commercial_evidence_sources (
            public_id,
            evidence_reference,
            property_id,
            reservation_id,
            sale_id,
            clearance_type,
            resource_row_version,
            document_version_id,
            evidence_digest,
            authority_reference,
            verification_method,
            registered_by_admin_id,
            verified_by_admin_id,
            verified_at,
            expires_at
         ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            UTC_TIMESTAMP(6),
            TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            )
         )`,
        [
            publicId,
            input.evidenceReference,
            target.propertyId,
            target.reservationId,
            target.saleId,
            target.type,
            target.resourceRowVersion,
            input.documentVersionId,
            input.evidenceDigest,
            input.authorityReference,
            input.verificationMethod,
            input.registeredByAdministratorId,
            input.verifiedByAdministratorId,
            input.validitySeconds,
        ],
        connection,
    );

    assertMutation(result);

    const source =
        await lockEvidenceSourceByPublicId(
            publicId,
            connection,
        );

    if (!source || source.revocationId !== null) {
        throw new Error(
            'Inserted evidence source unavailable.',
        );
    }

    return source;
}

/*
 * Caller must already hold the source and associated
 * commercial target locks and have consumed the
 * required administrator authorization proof.
 */
export async function insertEvidenceSourceRevocation(
    rawInput,
    connection,
) {
    assertCommercialTransaction(connection);

    const input =
        normalizeEvidenceSourceRevocation(
            rawInput,
        );

    const source = await queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM commercial_evidence_sources
         WHERE id = ?
         FOR UPDATE`,
        [input.sourceId],
        connection,
    );

    if (!source) {
        throw new Error(
            'Evidence source unavailable.',
        );
    }

    const existing = await queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM commercial_evidence_source_revocations
         WHERE source_id = ?
         FOR UPDATE`,
        [input.sourceId],
        connection,
    );

    if (existing) {
        throw new Error(
            'Evidence source already revoked.',
        );
    }

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO commercial_evidence_source_revocations (
            public_id,
            source_id,
            revoked_by_admin_id,
            reason_code,
            revoked_at
         ) VALUES (
            ?, ?, ?, ?,
            UTC_TIMESTAMP(6)
         )`,
        [
            publicId,
            input.sourceId,
            input.administratorId,
            input.reasonCode,
        ],
        connection,
    );

    assertMutation(result);

    return Object.freeze({
        publicId,
        affectedRows: result.affectedRows,
    });
}

export const EVIDENCE_SOURCE_MUTATION_CAPABILITIES =
    Object.freeze({
        transactionalRegistration: true,
        transactionalRevocation: true,
        databaseClockValidity: true,
        appendOnlySourceRecords: true,
        appendOnlyRevocationRecords: true,
        duplicateRevocationProtection: true,
        physicalDeletion: false,
        directHttpExposure: false,
        administratorAuthenticationRequired: true,
        activationReady: false,
    });
