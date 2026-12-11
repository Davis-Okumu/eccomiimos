import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    normalizeMoney,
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

function assertMutation(result) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            'Financial mutation did not affect one record.',
        );
    }

    return result;
}

export function findReversalAllocationLocator(
    allocationPublicId,
    saleId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(a.id AS CHAR) AS id,
            CAST(a.payment_id AS CHAR) AS payment_id,
            CAST(a.sale_installment_id AS CHAR)
                AS sale_installment_id
         FROM payment_allocations a
         INNER JOIN property_sale_installments i
            ON i.id = a.sale_installment_id
         WHERE a.public_id = ?
           AND i.sale_id = ?`,
        [
            normalizePublicId(allocationPublicId),
            normalizeDatabaseId(saleId),
        ],
        connection,
    );
}

export function lockReversalAllocation(
    allocationPublicId,
    paymentId,
    installmentId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(payment_id AS CHAR) AS payment_id,
            CAST(sale_installment_id AS CHAR)
                AS sale_installment_id,
            CAST(allocated_amount AS CHAR)
                AS allocated_amount,
            reversed_at
         FROM payment_allocations
         WHERE public_id = ?
           AND payment_id = ?
           AND sale_installment_id = ?
           AND reservation_id IS NULL
           AND invoice_id IS NULL
           AND invoice_installment_id IS NULL
         FOR UPDATE`,
        [
            normalizePublicId(allocationPublicId),
            normalizeDatabaseId(paymentId),
            normalizeDatabaseId(installmentId),
        ],
        connection,
    );
}

export async function reverseInstallmentAllocation(
    allocation,
    connection,
) {
    requireTransaction(connection);

    return assertMutation(
        await executeMutation(
            `UPDATE payment_allocations
             SET reversed_at = UTC_TIMESTAMP(6)
             WHERE id = ?
               AND payment_id = ?
               AND sale_installment_id = ?
               AND allocated_amount = ?
               AND reversed_at IS NULL
               AND reservation_id IS NULL
               AND invoice_id IS NULL
               AND invoice_installment_id IS NULL`,
            [
                normalizeDatabaseId(allocation.id),
                normalizeDatabaseId(
                    allocation.payment_id,
                ),
                normalizeDatabaseId(
                    allocation.sale_installment_id,
                ),
                normalizeMoney(
                    allocation.allocated_amount,
                ),
            ],
            connection,
        ),
    );
}

export async function persistInstallmentReversal(
    input,
    connection,
) {
    requireTransaction(connection);

    return assertMutation(
        await executeMutation(
            `UPDATE property_sale_installments
             SET
                paid_amount = ?,
                status = ?,
                paid_at = NULL
             WHERE id = ?
               AND sale_id = ?
               AND amount = ?
               AND paid_amount = ?
               AND status = ?
               AND ? < paid_amount
               AND ? >= 0`,
            [
                normalizeMoney(input.nextPaidAmount),
                input.nextStatus,
                normalizeDatabaseId(input.installmentId),
                normalizeDatabaseId(input.saleId),
                normalizeMoney(input.installmentAmount),
                normalizeMoney(input.previousPaidAmount),
                input.previousStatus,
                normalizeMoney(input.nextPaidAmount),
                normalizeMoney(input.nextPaidAmount),
            ],
            connection,
        ),
    );
}

export async function listSaleFinancialPaymentIds(
    saleId,
    connection,
) {
    requireTransaction(connection);

    const rows = await queryRows(
        `SELECT DISTINCT
            CAST(a.payment_id AS CHAR) AS payment_id
         FROM payment_allocations a
         INNER JOIN property_sale_installments i
            ON i.id = a.sale_installment_id
         WHERE i.sale_id = ?
         LIMIT 10001`,
        [normalizeDatabaseId(saleId)],
        connection,
    );

    if (rows.length > 10000) {
        throw new Error(
            'Sale financial evidence limit exceeded.',
        );
    }

    return rows.map(row =>
        normalizeDatabaseId(row.payment_id),
    ).sort((left, right) =>
        BigInt(left) < BigInt(right)
            ? -1
            : BigInt(left) > BigInt(right)
                ? 1
                : 0,
    );
}

export async function lockSaleAllocationHistory(
    saleId,
    connection,
) {
    requireTransaction(connection);

    const rows = await queryRows(
        `SELECT
            CAST(a.id AS CHAR) AS id,
            CAST(a.payment_id AS CHAR) AS payment_id,
            CAST(a.sale_installment_id AS CHAR)
                AS sale_installment_id,
            CAST(a.allocated_amount AS CHAR)
                AS allocated_amount,
            a.reversed_at
         FROM payment_allocations a
         INNER JOIN property_sale_installments i
            ON i.id = a.sale_installment_id
         WHERE i.sale_id = ?
         ORDER BY a.id ASC
         LIMIT 10001
         FOR UPDATE`,
        [normalizeDatabaseId(saleId)],
        connection,
    );

    if (rows.length > 10000) {
        throw new Error(
            'Sale allocation history limit exceeded.',
        );
    }

    return rows;
}
