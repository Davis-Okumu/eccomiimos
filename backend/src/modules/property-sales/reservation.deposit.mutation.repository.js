import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
    normalizeMoney,
    moneyUnits,
} from './commercial.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

function requireMutation(result, operation) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            `${operation} did not affect exactly one record.`,
        );
    }

    return result;
}

export function lockAllocationRequest(
    requestId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            public_id,
            CAST(payment_id AS CHAR) AS payment_id,
            CAST(reservation_id AS CHAR) AS reservation_id,
            CAST(allocated_amount AS CHAR) AS allocated_amount,
            CAST(allocated_by_admin_id AS CHAR)
                AS allocated_by_admin_id,
            reversed_at
         FROM payment_allocations
         WHERE public_id = ?
         FOR UPDATE`,
        [normalizePublicId(requestId)],
        connection,
    );
}

export async function insertReservationDepositAllocation(
    input,
    connection,
) {
    requireTransaction(connection);

    const amount = normalizeMoney(input.amount);

    if (moneyUnits(amount) <= 0n) {
        throw new TypeError(
            'Positive allocation amount required.',
        );
    }

    const result = await executeMutation(
        `INSERT INTO payment_allocations (
            public_id,
            payment_id,
            invoice_id,
            invoice_installment_id,
            sale_installment_id,
            reservation_id,
            allocated_amount,
            allocated_by_admin_id
         )
         SELECT
            ?,
            p.id,
            NULL,
            NULL,
            NULL,
            r.id,
            ?,
            ?
         FROM payments p
         INNER JOIN property_reservations r
            ON r.client_id = p.client_id
           AND r.currency = p.currency
         WHERE p.id = ?
           AND p.status = 'completed'
           AND p.paid_at IS NOT NULL
           AND p.verified_at IS NOT NULL
           AND p.failed_at IS NULL
           AND r.id = ?
           AND r.status = 'pending'
           AND r.released_at IS NULL
           AND r.expires_at > UTC_TIMESTAMP(6)`,
        [
            normalizePublicId(input.requestId),
            amount,
            normalizeDatabaseId(input.administratorId),
            normalizeDatabaseId(input.paymentId),
            normalizeDatabaseId(input.reservationId),
        ],
        connection,
    );

    return requireMutation(
        result,
        'Reservation deposit allocation',
    );
}

export async function bumpDepositReservationVersion(
    reservationId,
    expectedVersion,
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `UPDATE property_reservations
         SET row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'pending'
           AND released_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            normalizeDatabaseId(reservationId),
            normalizeDatabaseId(expectedVersion),
        ],
        connection,
    );

    return requireMutation(
        result,
        'Reservation deposit version update',
    );
}

export async function persistDepositConfirmation(
    reservationId,
    expectedVersion,
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `UPDATE property_reservations
         SET
            status = 'confirmed',
            row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'pending'
           AND released_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            normalizeDatabaseId(reservationId),
            normalizeDatabaseId(expectedVersion),
        ],
        connection,
    );

    return requireMutation(
        result,
        'Reservation deposit confirmation',
    );
}
