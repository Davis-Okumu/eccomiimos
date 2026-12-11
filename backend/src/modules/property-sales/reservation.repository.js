import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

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

function assertAffected(result, operation) {
    if (!result || result.affectedRows !== 1) {
        throw new Error(`${operation} was not persisted.`);
    }
}

export function lockReservationUnit(
    propertyId,
    unitId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            status,
            currency,
            CAST(price AS CHAR) AS price,
            CAST(row_version AS CHAR) AS row_version,
            (
                available_from IS NULL
                OR available_from <= UTC_TIMESTAMP(6)
            ) AS is_available
         FROM property_units
         WHERE property_id = ?
           AND id = ?
         FOR UPDATE`,
        [propertyId, unitId],
        executor,
    );
}

export function findConflictingReservation(
    propertyId,
    unitId,
    executor,
) {
    requireExecutor(executor);

    /*
     * Expired timestamps alone do not release inventory.
     * An explicit transactional release is required.
     */
    return queryOne(
        `SELECT public_id
         FROM property_reservations
         WHERE property_id = ?
           AND (
               ? IS NULL
               OR property_unit_id IS NULL
               OR property_unit_id = ?
           )
           AND (
               status NOT IN ('cancelled', 'expired')
               OR released_at IS NULL
           )
         ORDER BY id ASC
         LIMIT 1
         FOR UPDATE`,
        [propertyId, unitId, unitId],
        executor,
    );
}

export function findCommercialInventoryConflict(
    propertyId,
    unitId,
    executor,
) {
    requireExecutor(executor);

    /*
     * Unknown or unreconciled commercial statuses
     * conservatively block inventory reuse.
     */
    return queryOne(
        `SELECT
            EXISTS (
                SELECT 1
                FROM property_sales
                WHERE property_id = ?
                  AND (
                      ? IS NULL
                      OR property_unit_id IS NULL
                      OR property_unit_id = ?
                  )
                  AND status <> 'cancelled'
            ) AS has_sale,
            EXISTS (
                SELECT 1
                FROM property_leases
                WHERE property_id = ?
                  AND (
                      ? IS NULL
                      OR property_unit_id IS NULL
                      OR property_unit_id = ?
                  )
                  AND status NOT IN (
                      'cancelled', 'terminated', 'expired'
                  )
            ) AS has_lease`,
        [
            propertyId,
            unitId,
            unitId,
            propertyId,
            unitId,
            unitId,
        ],
        executor,
    );
}

export function findReservationForOffer(
    offerId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT public_id
         FROM property_reservations
         WHERE offer_id = ?
         ORDER BY id ASC
         LIMIT 1
         FOR UPDATE`,
        [offerId],
        executor,
    );
}

export async function insertReservation(
    input,
    executor,
) {
    requireExecutor(executor);

    const publicId = randomUUID();
    const reference = `RES-${publicId}`;

    const result = await executeMutation(
        `INSERT INTO property_reservations (
            public_id,
            property_id,
            property_unit_id,
            client_id,
            offer_id,
            reference,
            status,
            deposit_amount,
            currency,
            reserved_at,
            expires_at
         ) VALUES (
            ?, ?, ?, ?, ?, ?, 'pending', ?, ?,
            UTC_TIMESTAMP(6),
            TIMESTAMPADD(
                HOUR, ?, UTC_TIMESTAMP(6)
            )
         )`,
        [
            publicId,
            input.propertyId,
            input.unitId,
            input.clientId,
            input.offerId,
            reference,
            input.depositAmount,
            input.currency,
            input.validityHours,
        ],
        executor,
    );

    assertAffected(result, 'Reservation insertion');

    return publicId;
}

export function acceptReservationOffer(
    input,
    executor,
) {
    requireExecutor(executor);

    return executeMutation(
        `UPDATE property_offers
         SET status = 'accepted',
             assigned_admin_id = ?,
             responded_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status IN ('pending', 'under_review')
           AND (
               expires_at IS NULL
               OR expires_at > UTC_TIMESTAMP(6)
           )`,
        [
            input.administratorId,
            input.offerId,
            input.rowVersion,
        ],
        executor,
    );
}

export async function transitionPropertyInventory(
    input,
    executor,
) {
    requireExecutor(executor);

    const allowed = (
        input.previousStatus === 'available' &&
        input.nextStatus === 'reserved'
    ) || (
        input.previousStatus === 'reserved' &&
        input.nextStatus === 'available'
    );

    if (!allowed) {
        throw new TypeError(
            'Invalid reservation inventory transition.',
        );
    }

    const result = await executeMutation(
        `UPDATE properties
         SET status = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND status = ?
           AND archived_at IS NULL`,
        [
            input.nextStatus,
            input.propertyId,
            input.previousStatus,
        ],
        executor,
    );

    assertAffected(
        result,
        'Property inventory transition',
    );

    const history = await executeMutation(
        `INSERT INTO property_status_history (
            public_id,
            property_id,
            previous_status,
            new_status,
            changed_by_admin_id,
            reason
         ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            input.propertyId,
            input.previousStatus,
            input.nextStatus,
            input.administratorId,
            input.reason,
        ],
        executor,
    );

    assertAffected(history, 'Property status history');

    return result;
}

export function transitionUnitInventory(
    input,
    executor,
) {
    requireExecutor(executor);

    const allowed = (
        input.previousStatus === 'active' &&
        input.nextStatus === 'reserved'
    ) || (
        input.previousStatus === 'reserved' &&
        input.nextStatus === 'active'
    );

    if (!allowed) {
        throw new TypeError(
            'Invalid unit inventory transition.',
        );
    }

    return executeMutation(
        `UPDATE property_units
         SET status = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND property_id = ?
           AND status = ?
           AND row_version = ?`,
        [
            input.nextStatus,
            input.unitId,
            input.propertyId,
            input.previousStatus,
            input.rowVersion,
        ],
        executor,
    );
}

const RESERVATION_COLUMNS = `
    r.public_id AS publicId,
    r.reference,
    p.public_id AS propertyId,
    u.public_id AS unitId,
    o.public_id AS offerId,
    r.status,
    CAST(r.deposit_amount AS CHAR) AS depositAmount,
    r.currency,
    r.reserved_at AS reservedAt,
    r.expires_at AS expiresAt,
    r.released_at AS releasedAt,
    CAST(r.row_version AS CHAR) AS rowVersion,
    r.created_at AS createdAt,
    r.updated_at AS updatedAt
`;

const RESERVATION_JOINS = `
    FROM property_reservations r
    INNER JOIN properties p
        ON p.id = r.property_id
    INNER JOIN clients c
        ON c.id = r.client_id
    LEFT JOIN property_units u
        ON u.id = r.property_unit_id
       AND u.property_id = r.property_id
    LEFT JOIN property_offers o
        ON o.id = r.offer_id
`;

export function findReservation(
    publicId,
    clientId,
    executor,
) {
    const ownership = clientId === null
        ? ''
        : 'AND r.client_id = ?';

    const columns = clientId === null
        ? `${RESERVATION_COLUMNS}, c.public_id AS clientId`
        : RESERVATION_COLUMNS;

    return queryOne(
        `SELECT ${columns}
         ${RESERVATION_JOINS}
         WHERE r.public_id = ?
         ${ownership}`,
        clientId === null
            ? [publicId]
            : [publicId, clientId],
        executor,
    );
}

export function listReservations(
    clientId,
    pagination,
    executor,
) {
    const ownership = clientId === null
        ? ''
        : 'WHERE r.client_id = ?';

    const columns = clientId === null
        ? `${RESERVATION_COLUMNS}, c.public_id AS clientId`
        : RESERVATION_COLUMNS;

    const parameters = clientId === null
        ? [pagination.limit, pagination.offset]
        : [
            clientId,
            pagination.limit,
            pagination.offset,
        ];

    return queryRows(
        `SELECT ${columns}
         ${RESERVATION_JOINS}
         ${ownership}
         ORDER BY r.id DESC
         LIMIT ? OFFSET ?`,
        parameters,
        executor,
    );
}

export function findReservationLocator(
    publicId,
    clientId,
    executor,
) {
    const ownership = clientId === null
        ? ''
        : 'AND r.client_id = ?';

    return queryOne(
        `SELECT p.public_id AS propertyPublicId
         FROM property_reservations r
         INNER JOIN properties p
            ON p.id = r.property_id
         WHERE r.public_id = ?
         ${ownership}`,
        clientId === null
            ? [publicId]
            : [publicId, clientId],
        executor,
    );
}

export function lockReservation(
    publicId,
    propertyId,
    clientId,
    executor,
) {
    requireExecutor(executor);

    const ownership = clientId === null
        ? ''
        : 'AND client_id = ?';

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(property_unit_id AS CHAR) AS property_unit_id,
            CAST(client_id AS CHAR) AS client_id,
            CAST(offer_id AS CHAR) AS offer_id,
            CAST(deposit_amount AS CHAR) AS deposit_amount,
            currency,
            status,
            released_at,
            CAST(row_version AS CHAR) AS row_version,
            (
                expires_at <= UTC_TIMESTAMP(6)
            ) AS is_expired
         FROM property_reservations
         WHERE public_id = ?
           AND property_id = ?
         ${ownership}
         FOR UPDATE`,
        clientId === null
            ? [publicId, propertyId]
            : [publicId, propertyId, clientId],
        executor,
    );
}

export function releaseReservation(
    input,
    executor,
) {
    requireExecutor(executor);

    if (!['cancelled', 'expired'].includes(input.status)) {
        throw new TypeError(
            'Invalid reservation release status.',
        );
    }

    const expiryFence = input.status === 'expired'
        ? 'AND expires_at <= UTC_TIMESTAMP(6)'
        : '';

    return executeMutation(
        `UPDATE property_reservations
         SET status = ?,
             released_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'pending'
           AND released_at IS NULL
         ${expiryFence}`,
        [
            input.status,
            input.reservationId,
            input.rowVersion,
        ],
        executor,
    );
}

export function listExpiredReservationCandidates(
    limit,
    executor,
) {
    return queryRows(
        `SELECT
            public_id AS publicId,
            CAST(row_version AS CHAR) AS rowVersion
         FROM property_reservations
         WHERE status = 'pending'
           AND released_at IS NULL
           AND expires_at <= UTC_TIMESTAMP(6)
         ORDER BY expires_at ASC, id ASC
         LIMIT ?`,
        [limit],
        executor,
    );
}

export function findReservationConversion(
    reservationId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT public_id
         FROM property_sales
         WHERE reservation_id = ?
         ORDER BY id ASC
         LIMIT 1
         FOR UPDATE`,
        [reservationId],
        executor,
    );
}
