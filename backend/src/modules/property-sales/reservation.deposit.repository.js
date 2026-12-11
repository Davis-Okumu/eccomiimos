import {
    queryOne,
    queryRows,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

const MAXIMUM_RECORDS = 10000;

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

function assertRecordLimit(rows) {
    if (
        !Array.isArray(rows) ||
        rows.length > MAXIMUM_RECORDS
    ) {
        throw new Error(
            'Financial evidence record limit exceeded.',
        );
    }

    return rows;
}

const PAYMENT_COLUMNS = `
    CAST(id AS CHAR) AS id,
    public_id,
    CAST(client_id AS CHAR) AS client_id,
    CAST(amount AS CHAR) AS amount,
    currency,
    status,
    paid_at,
    verified_at,
    failed_at,
    CAST(row_version AS CHAR) AS row_version
`;

export function lockDepositPayment(
    paymentPublicId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT ${PAYMENT_COLUMNS}
         FROM payments
         WHERE public_id = ?
         FOR UPDATE`,
        [normalizePublicId(paymentPublicId)],
        connection,
    );
}

export function lockDepositPaymentById(
    paymentId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT ${PAYMENT_COLUMNS}
         FROM payments
         WHERE id = ?
         FOR UPDATE`,
        [normalizeDatabaseId(paymentId)],
        connection,
    );
}

export async function lockPaymentAllocations(
    paymentId,
    connection,
) {
    requireTransaction(connection);

    return assertRecordLimit(
        await queryRows(
            `SELECT
                CAST(id AS CHAR) AS id,
                public_id,
                CAST(payment_id AS CHAR) AS payment_id,
                CAST(invoice_id AS CHAR) AS invoice_id,
                CAST(invoice_installment_id AS CHAR)
                    AS invoice_installment_id,
                CAST(sale_installment_id AS CHAR)
                    AS sale_installment_id,
                CAST(reservation_id AS CHAR)
                    AS reservation_id,
                CAST(allocated_amount AS CHAR)
                    AS allocated_amount,
                reversed_at
             FROM payment_allocations
             WHERE payment_id = ?
             ORDER BY id ASC
             LIMIT 10001
             FOR UPDATE`,
            [normalizeDatabaseId(paymentId)],
            connection,
        ),
    );
}

export async function lockPaymentRefunds(
    paymentId,
    connection,
) {
    requireTransaction(connection);

    return assertRecordLimit(
        await queryRows(
            `SELECT
                CAST(id AS CHAR) AS id,
                CAST(payment_id AS CHAR) AS payment_id,
                CAST(amount AS CHAR) AS amount,
                status,
                completed_at
             FROM payment_refunds
             WHERE payment_id = ?
             ORDER BY id ASC
             LIMIT 10001
             FOR UPDATE`,
            [normalizeDatabaseId(paymentId)],
            connection,
        ),
    );
}

export async function listReservationDepositPaymentIds(
    reservationId,
    connection,
) {
    requireTransaction(connection);

    return assertRecordLimit(
        await queryRows(
            `SELECT DISTINCT
                CAST(payment_id AS CHAR) AS payment_id
             FROM payment_allocations
             WHERE reservation_id = ?
               AND reversed_at IS NULL
             ORDER BY payment_id ASC
             LIMIT 10001`,
            [normalizeDatabaseId(reservationId)],
            connection,
        ),
    );
}
