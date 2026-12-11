import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    NEGOTIATION_LIMITS,
} from './negotiation.validation.js';

function requireExecutor(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

export function findNegotiationOfferLocator(
    offerPublicId,
    executor,
) {
    return queryOne(
        `SELECT
            p.public_id AS propertyPublicId
         FROM property_offers o
         INNER JOIN properties p
            ON p.id = o.property_id
         WHERE o.public_id = ?`,
        [offerPublicId],
        executor,
    );
}

export function lockNegotiationOffer(
    offerPublicId,
    propertyId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(property_unit_id AS CHAR) AS property_unit_id,
            CAST(client_id AS CHAR) AS client_id,
            CAST(offer_amount AS CHAR) AS offer_amount,
            currency,
            status,
            expires_at,
            CAST(row_version AS CHAR) AS row_version,
            (
                expires_at IS NOT NULL
                AND expires_at <= UTC_TIMESTAMP(6)
            ) AS is_expired
         FROM property_offers
         WHERE public_id = ?
           AND property_id = ?
         FOR UPDATE`,
        [offerPublicId, propertyId],
        executor,
    );
}

export function lockNegotiationRounds(
    offerId,
    executor,
) {
    requireExecutor(executor);

    return queryRows(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            sequence_number,
            CAST(amount AS CHAR) AS amount,
            currency,
            status,
            CAST(row_version AS CHAR) AS row_version,
            (
                expires_at <= UTC_TIMESTAMP(6)
            ) AS is_expired
         FROM property_offer_negotiations
         WHERE offer_id = ?
         ORDER BY sequence_number ASC
         LIMIT 101
         FOR UPDATE`,
        [offerId],
        executor,
    );
}

export function closePendingNegotiation(
    negotiationId,
    nextStatus,
    executor,
) {
    requireExecutor(executor);

    if (!['expired', 'superseded'].includes(nextStatus)) {
        throw new TypeError('Invalid closing status.');
    }

    return executeMutation(
        `UPDATE property_offer_negotiations
         SET status = ?,
             responded_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND status = 'pending'`,
        [nextStatus, negotiationId],
        executor,
    );
}

export async function insertNegotiation(
    input,
    executor,
) {
    requireExecutor(executor);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO property_offer_negotiations (
            public_id,
            offer_id,
            sequence_number,
            proposed_by_admin_id,
            amount,
            currency,
            message,
            status,
            expires_at
         )
         SELECT
            ?, id, ?, ?, ?, ?, ?, 'pending',
            LEAST(
                COALESCE(
                    expires_at,
                    TIMESTAMPADD(
                        HOUR, ?, UTC_TIMESTAMP(6)
                    )
                ),
                TIMESTAMPADD(
                    HOUR, ?, UTC_TIMESTAMP(6)
                )
            )
         FROM property_offers
         WHERE id = ?
           AND status IN ('pending', 'under_review')
           AND (
               expires_at IS NULL
               OR expires_at > UTC_TIMESTAMP(6)
           )`,
        [
            publicId,
            input.sequenceNumber,
            input.administratorId,
            input.amount,
            input.currency,
            input.message,
            NEGOTIATION_LIMITS.validityHours,
            NEGOTIATION_LIMITS.validityHours,
            input.offerId,
        ],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error('Counteroffer insertion failed.');
    }

    return publicId;
}

export function bumpNegotiationOfferVersion(
    offerId,
    expectedVersion,
    executor,
) {
    requireExecutor(executor);

    return executeMutation(
        `UPDATE property_offers
         SET status = 'under_review',
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status IN ('pending', 'under_review')
           AND (
               expires_at IS NULL
               OR expires_at > UTC_TIMESTAMP(6)
           )`,
        [offerId, expectedVersion],
        executor,
    );
}

export function respondToNegotiation(
    input,
    executor,
) {
    requireExecutor(executor);

    if (!['accepted', 'rejected'].includes(input.decision)) {
        throw new TypeError('Invalid response.');
    }

    return executeMutation(
        `UPDATE property_offer_negotiations
         SET status = ?,
             responded_by_client_id = ?,
             responded_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND offer_id = ?
           AND row_version = ?
           AND status = 'pending'
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            input.decision,
            input.clientId,
            input.negotiationId,
            input.offerId,
            input.rowVersion,
        ],
        executor,
    );
}

export function withdrawNegotiation(
    input,
    executor,
) {
    requireExecutor(executor);

    return executeMutation(
        `UPDATE property_offer_negotiations
         SET status = 'withdrawn',
             withdrawn_by_admin_id = ?,
             responded_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND offer_id = ?
           AND row_version = ?
           AND status = 'pending'
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            input.administratorId,
            input.negotiationId,
            input.offerId,
            input.rowVersion,
        ],
        executor,
    );
}

export function listNegotiationHistory(
    offerPublicId,
    clientId,
    executor,
) {
    const ownership = clientId === null
        ? ''
        : 'AND o.client_id = ?';

    const parameters = clientId === null
        ? [offerPublicId]
        : [offerPublicId, clientId];

    return queryRows(
        `SELECT
            n.public_id AS publicId,
            o.public_id AS offerId,
            n.sequence_number AS sequenceNumber,
            CAST(n.amount AS CHAR) AS amount,
            n.currency,
            n.message,
            CASE
                WHEN n.status = 'pending'
                 AND (
                    n.expires_at <= UTC_TIMESTAMP(6)
                    OR (
                        o.expires_at IS NOT NULL
                        AND o.expires_at <= UTC_TIMESTAMP(6)
                    )
                 )
                THEN 'expired'
                WHEN n.status = 'pending'
                 AND o.status NOT IN (
                    'pending', 'under_review'
                 )
                THEN 'superseded'
                ELSE n.status
            END AS status,
            n.expires_at AS expiresAt,
            n.responded_at AS respondedAt,
            CAST(n.row_version AS CHAR) AS rowVersion,
            n.created_at AS createdAt
         FROM property_offer_negotiations n
         INNER JOIN property_offers o
            ON o.id = n.offer_id
         WHERE o.public_id = ?
         ${ownership}
         ORDER BY n.sequence_number ASC
         LIMIT 100`,
        parameters,
        executor,
    );
}
