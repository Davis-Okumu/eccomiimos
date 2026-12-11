import {
    randomUUID,
} from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    COMMERCIAL_LIMITS,
} from './commercial.policy.js';

function requireTransaction(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

export function lockOfferProperty(publicId, executor) {
    requireTransaction(executor);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            listing_type,
            status,
            visibility,
            currency,
            CAST(asking_price AS CHAR) AS asking_price,
            CAST(minimum_price AS CHAR) AS minimum_price,
            is_negotiable,
            price_on_request,
            archived_at,
            (
                published_at IS NOT NULL
                AND published_at <= UTC_TIMESTAMP(6)
            ) AS is_published
         FROM properties
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export function lockOfferUnit(
    propertyId,
    unitPublicId,
    executor,
) {
    requireTransaction(executor);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            status,
            currency,
            CAST(price AS CHAR) AS price,
            (
                available_from IS NULL
                OR available_from <= UTC_TIMESTAMP(6)
            ) AS is_available
         FROM property_units
         WHERE property_id = ?
           AND public_id = ?
         FOR UPDATE`,
        [propertyId, unitPublicId],
        executor,
    );
}

export function lockOfferClient(clientId, executor) {
    requireTransaction(executor);

    return queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM clients
         WHERE id = ?
         FOR UPDATE`,
        [clientId],
        executor,
    );
}

export function countPropertyUnits(propertyId, executor) {
    requireTransaction(executor);

    return queryOne(
        `SELECT COUNT(*) AS total
         FROM property_units
         WHERE property_id = ?`,
        [propertyId],
        executor,
    );
}

export function findOpenClientOffer(
    propertyId,
    unitId,
    clientId,
    executor,
) {
    requireTransaction(executor);

    return queryOne(
        `SELECT public_id
         FROM property_offers
         WHERE property_id = ?
           AND property_unit_id <=> ?
           AND client_id = ?
           AND status IN ('pending', 'under_review')
           AND (
               expires_at IS NULL
               OR expires_at > UTC_TIMESTAMP(6)
           )
         LIMIT 1
         FOR UPDATE`,
        [propertyId, unitId, clientId],
        executor,
    );
}

export async function insertOffer(input, executor) {
    requireTransaction(executor);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO property_offers (
            public_id,
            property_id,
            property_unit_id,
            client_id,
            offer_amount,
            currency,
            status,
            client_message,
            expires_at
         ) VALUES (
            ?, ?, ?, ?, ?, ?, 'pending', ?,
            TIMESTAMPADD(
                HOUR,
                ?,
                UTC_TIMESTAMP(6)
            )
         )`,
        [
            publicId,
            input.propertyId,
            input.unitId,
            input.clientId,
            input.amount,
            input.currency,
            input.message,
            COMMERCIAL_LIMITS.offerValidityHours,
        ],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error('Offer insertion failed.');
    }

    return publicId;
}

const CLIENT_COLUMNS = `
    o.public_id AS publicId,
    p.public_id AS propertyId,
    u.public_id AS unitId,
    CAST(o.offer_amount AS CHAR) AS amount,
    o.currency,
    o.status,
    o.client_message AS message,
    o.expires_at AS expiresAt,
    o.responded_at AS respondedAt,
    CAST(o.row_version AS CHAR) AS rowVersion,
    o.created_at AS createdAt,
    o.updated_at AS updatedAt
`;

const ADMIN_COLUMNS = `
    ${CLIENT_COLUMNS},
    c.public_id AS clientId,
    o.internal_notes AS internalNotes
`;

const OFFER_JOINS = `
    FROM property_offers o
    INNER JOIN properties p
        ON p.id = o.property_id
    INNER JOIN clients c
        ON c.id = o.client_id
    LEFT JOIN property_units u
        ON u.id = o.property_unit_id
       AND u.property_id = o.property_id
`;

export function findClientOffer(
    publicId,
    clientId,
    executor,
) {
    return queryOne(
        `SELECT ${CLIENT_COLUMNS}
         ${OFFER_JOINS}
         WHERE o.public_id = ?
           AND o.client_id = ?`,
        [publicId, clientId],
        executor,
    );
}

export function listClientOffers(
    clientId,
    pagination,
    executor,
) {
    return queryRows(
        `SELECT ${CLIENT_COLUMNS}
         ${OFFER_JOINS}
         WHERE o.client_id = ?
         ORDER BY o.id DESC
         LIMIT ? OFFSET ?`,
        [
            clientId,
            pagination.limit,
            pagination.offset,
        ],
        executor,
    );
}

export function findAdministratorOffer(
    publicId,
    executor,
) {
    return queryOne(
        `SELECT ${ADMIN_COLUMNS}
         ${OFFER_JOINS}
         WHERE o.public_id = ?`,
        [publicId],
        executor,
    );
}

export function listAdministratorOffers(
    pagination,
    executor,
) {
    return queryRows(
        `SELECT ${ADMIN_COLUMNS}
         ${OFFER_JOINS}
         ORDER BY o.id DESC
         LIMIT ? OFFSET ?`,
        [
            pagination.limit,
            pagination.offset,
        ],
        executor,
    );
}

export function lockOffer(
    publicId,
    clientId,
    executor,
) {
    requireTransaction(executor);

    const ownershipClause = clientId === null
        ? ''
        : 'AND client_id = ?';

    const parameters = clientId === null
        ? [publicId]
        : [publicId, clientId];

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(client_id AS CHAR) AS client_id,
            CAST(row_version AS CHAR) AS row_version,
            status,
            (
                expires_at IS NOT NULL
                AND expires_at <= UTC_TIMESTAMP(6)
            ) AS is_expired
         FROM property_offers
         WHERE public_id = ?
         ${ownershipClause}
         FOR UPDATE`,
        parameters,
        executor,
    );
}

export function withdrawClientOffer(
    offerId,
    clientId,
    version,
    executor,
) {
    requireTransaction(executor);

    return executeMutation(
        `UPDATE property_offers
         SET status = 'withdrawn',
             row_version = row_version + 1
         WHERE id = ?
           AND client_id = ?
           AND row_version = ?
           AND status IN ('pending', 'under_review')
           AND (
               expires_at IS NULL
               OR expires_at > UTC_TIMESTAMP(6)
           )`,
        [offerId, clientId, version],
        executor,
    );
}

export function updateAdministratorOffer(
    input,
    executor,
) {
    requireTransaction(executor);

    return executeMutation(
        `UPDATE property_offers
         SET status = ?,
             assigned_admin_id = ?,
             internal_notes = ?,
             responded_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = ?
           AND (
               expires_at IS NULL
               OR expires_at > UTC_TIMESTAMP(6)
           )`,
        [
            input.status,
            input.administratorId,
            input.internalNotes,
            input.offerId,
            input.rowVersion,
            input.previousStatus,
        ],
        executor,
    );
}

export function expireOffersForProperty(
    propertyId,
    executor,
) {
    requireTransaction(executor);

    return executeMutation(
        `UPDATE property_offers
         SET status = 'expired',
             row_version = row_version + 1
         WHERE property_id = ?
           AND status IN ('pending', 'under_review')
           AND expires_at IS NOT NULL
           AND expires_at <= UTC_TIMESTAMP(6)`,
        [propertyId],
        executor,
    );
}
