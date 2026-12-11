import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    CLEARANCE_LIMITS,
    normalizeClearanceTarget,
    normalizeClearanceApproval,
    normalizeRevocationReason,
} from './sale.evidence.policy.js';

function assertMutation(result) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            'Clearance evidence persistence failed.',
        );
    }
}

const EVIDENCE_PROJECTION = `
    CAST(e.id AS CHAR) AS id,
    e.public_id,
    CAST(e.property_id AS CHAR) AS property_id,
    CAST(e.reservation_id AS CHAR) AS reservation_id,
    CAST(e.sale_id AS CHAR) AS sale_id,
    e.clearance_type,
    CAST(e.resource_row_version AS CHAR)
        AS resource_row_version,
    e.evidence_reference,
    e.evidence_digest,
    CAST(e.approved_by_admin_id AS CHAR)
        AS approved_by_admin_id,
    e.approved_at,
    e.expires_at,
    CAST(r.id AS CHAR) AS revocation_id,
    CASE
        WHEN e.approved_at <= UTC_TIMESTAMP(6)
         AND e.expires_at > UTC_TIMESTAMP(6)
         AND r.id IS NULL
        THEN 1
        ELSE 0
    END AS is_current
`;

export function lockClearanceEvidence(
    publicId,
    connection,
) {
    assertCommercialTransaction(connection);

    return queryOne(
        `SELECT ${EVIDENCE_PROJECTION}
         FROM commercial_clearance_evidence e
         LEFT JOIN commercial_clearance_revocations r
            ON r.evidence_id = e.id
         WHERE e.public_id = ?
         FOR UPDATE`,
        [normalizePublicId(publicId)],
        connection,
    );
}

export async function lockCurrentClearanceEvidence(
    rawTarget,
    connection,
) {
    assertCommercialTransaction(connection);

    const target =
        normalizeClearanceTarget(rawTarget);

    const rows = await queryRows(
        `SELECT ${EVIDENCE_PROJECTION}
         FROM commercial_clearance_evidence e
         LEFT JOIN commercial_clearance_revocations r
            ON r.evidence_id = e.id
         WHERE e.property_id = ?
           AND e.reservation_id <=> ?
           AND e.sale_id <=> ?
           AND e.clearance_type = ?
           AND e.resource_row_version = ?
           AND e.approved_at <= UTC_TIMESTAMP(6)
           AND e.expires_at > UTC_TIMESTAMP(6)
           AND r.id IS NULL
         ORDER BY e.id
         LIMIT 101
         FOR UPDATE`,
        [
            target.propertyId,
            target.reservationId,
            target.saleId,
            target.type,
            target.resourceRowVersion,
        ],
        connection,
    );

    if (
        rows.length >
        CLEARANCE_LIMITS.maximumMatchingEvidence
    ) {
        throw new Error(
            'Clearance evidence limit exceeded.',
        );
    }

    return rows;
}

/*
 * Internal repository primitive.
 *
 * The caller must already have performed fresh
 * administrator authorization, evidence verification,
 * target locking and approval policy checks.
 */
export async function insertClearanceEvidence(
    rawApproval,
    connection,
) {
    assertCommercialTransaction(connection);

    const approval =
        normalizeClearanceApproval(rawApproval);

    const target = approval.target;

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO commercial_clearance_evidence (
            public_id,
            property_id,
            reservation_id,
            sale_id,
            clearance_type,
            resource_row_version,
            evidence_reference,
            evidence_digest,
            approved_by_admin_id,
            approved_at,
            expires_at
         ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?,
            UTC_TIMESTAMP(6),
            TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            )
         )`,
        [
            publicId,
            target.propertyId,
            target.reservationId,
            target.saleId,
            target.type,
            target.resourceRowVersion,
            approval.evidenceReference,
            approval.evidenceDigest,
            approval.administratorId,
            approval.validitySeconds,
        ],
        connection,
    );

    assertMutation(result);

    const evidence =
        await lockClearanceEvidence(
            publicId,
            connection,
        );

    if (!evidence) {
        throw new Error(
            'Inserted clearance evidence unavailable.',
        );
    }

    return evidence;
}

export async function insertClearanceRevocation({
    evidenceId,
    administratorId,
    reasonCode,
}, connection) {
    assertCommercialTransaction(connection);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO commercial_clearance_revocations (
            public_id,
            evidence_id,
            revoked_by_admin_id,
            reason_code,
            revoked_at
         ) VALUES (
            ?, ?, ?, ?,
            UTC_TIMESTAMP(6)
         )`,
        [
            publicId,
            normalizeDatabaseId(evidenceId),
            normalizeDatabaseId(administratorId),
            normalizeRevocationReason(reasonCode),
        ],
        connection,
    );

    assertMutation(result);

    return Object.freeze({
        publicId,
        affectedRows: result.affectedRows,
    });
}

export const SALE_EVIDENCE_REPOSITORY_CAPABILITIES =
    Object.freeze({
        transactionalPersistence: true,
        appendOnlyApprovalRecords: true,
        appendOnlyRevocationRecords: true,
        exactResourceVersionLookup: true,
        databaseClockExpiration: true,
        boundedEvidenceRetrieval: true,
        physicalDeletion: false,
        publicMutationInterface: false,
        activationReady: false,
    });
