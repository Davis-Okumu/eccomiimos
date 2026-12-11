import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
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

function assertMutation(result, operation) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            `${operation} persistence failed.`,
        );
    }

    return result;
}

export function lockTransferSale(
    saleId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(reservation_id AS CHAR)
                AS reservation_id,
            CAST(client_id AS CHAR) AS client_id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(property_unit_id AS CHAR)
                AS property_unit_id,
            CAST(sales_admin_id AS CHAR)
                AS sales_admin_id,
            CAST(agreed_price AS CHAR)
                AS agreed_price,
            CAST(total_amount AS CHAR)
                AS total_amount,
            currency,
            status,
            transaction_type
         FROM property_sales
         WHERE id = ?
         FOR UPDATE`,
        [normalizeDatabaseId(saleId)],
        connection,
    );
}

export function lockTransferInstallments(
    saleId,
    connection,
) {
    requireTransaction(connection);

    return queryRows(
        `SELECT
            CAST(id AS CHAR) AS id,
            installment_number,
            DATE_FORMAT(
                due_date, '%Y-%m-%d'
            ) AS due_date,
            CAST(amount AS CHAR) AS amount,
            CAST(paid_amount AS CHAR)
                AS paid_amount,
            status,
            paid_at
         FROM property_sale_installments
         WHERE sale_id = ?
         ORDER BY installment_number ASC
         LIMIT 121
         FOR UPDATE`,
        [normalizeDatabaseId(saleId)],
        connection,
    );
}

export function findExistingDepositTransfer(
    reservationId,
    saleId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id
         FROM reservation_deposit_transfers
         WHERE reservation_id = ?
            OR sale_id = ?
         LIMIT 1
         FOR UPDATE`,
        [
            normalizeDatabaseId(reservationId),
            normalizeDatabaseId(saleId),
        ],
        connection,
    );
}

export async function insertDepositTransfer(
    input,
    connection,
) {
    requireTransaction(connection);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO reservation_deposit_transfers (
            public_id,
            reservation_id,
            sale_id,
            transferred_by_admin_id,
            transferred_amount,
            currency
         ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
            publicId,
            normalizeDatabaseId(input.reservationId),
            normalizeDatabaseId(input.saleId),
            normalizeDatabaseId(input.administratorId),
            normalizeMoney(input.amount),
            input.currency,
        ],
        connection,
    );

    assertMutation(result, 'Deposit transfer');

    const transfer = await queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id
         FROM reservation_deposit_transfers
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        connection,
    );

    if (!transfer) {
        throw new Error(
            'Deposit transfer could not be retrieved.',
        );
    }

    return transfer;
}

export async function reverseSourceAllocation(
    input,
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `UPDATE payment_allocations
         SET reversed_at = UTC_TIMESTAMP(6)
         WHERE id = ?
           AND payment_id = ?
           AND reservation_id = ?
           AND allocated_amount = ?
           AND reversed_at IS NULL
           AND invoice_id IS NULL
           AND invoice_installment_id IS NULL
           AND sale_installment_id IS NULL`,
        [
            normalizeDatabaseId(input.allocationId),
            normalizeDatabaseId(input.paymentId),
            normalizeDatabaseId(input.reservationId),
            normalizeMoney(input.amount),
        ],
        connection,
    );

    return assertMutation(
        result,
        'Source allocation reversal',
    );
}

export async function insertReplacementAllocation(
    input,
    connection,
) {
    requireTransaction(connection);

    const amount = normalizeMoney(input.amount);

    if (moneyUnits(amount) <= 0n) {
        throw new TypeError(
            'Positive replacement amount required.',
        );
    }

    const publicId = randomUUID();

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
            i.id,
            NULL,
            ?,
            ?
         FROM payments p
         INNER JOIN property_sales s
            ON s.client_id = p.client_id
           AND s.currency = p.currency
         INNER JOIN property_sale_installments i
            ON i.sale_id = s.id
         WHERE p.id = ?
           AND s.id = ?
           AND i.id = ?
           AND s.status = 'pending'
           AND p.status = 'completed'
           AND p.paid_at IS NOT NULL
           AND p.verified_at IS NOT NULL
           AND p.failed_at IS NULL`,
        [
            publicId,
            amount,
            normalizeDatabaseId(input.administratorId),
            normalizeDatabaseId(input.paymentId),
            normalizeDatabaseId(input.saleId),
            normalizeDatabaseId(input.installmentId),
        ],
        connection,
    );

    assertMutation(
        result,
        'Replacement installment allocation',
    );

    const allocation = await queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM payment_allocations
         WHERE public_id = ?
         FOR UPDATE`,
        [normalizePublicId(publicId)],
        connection,
    );

    if (!allocation) {
        throw new Error(
            'Replacement allocation missing.',
        );
    }

    return allocation;
}

export async function insertTransferItem(
    input,
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `INSERT INTO reservation_deposit_transfer_items (
            transfer_id,
            source_allocation_id,
            replacement_allocation_id,
            sale_installment_id,
            transferred_amount
         ) VALUES (?, ?, ?, ?, ?)`,
        [
            normalizeDatabaseId(input.transferId),
            normalizeDatabaseId(input.sourceAllocationId),
            normalizeDatabaseId(input.replacementAllocationId),
            normalizeDatabaseId(input.installmentId),
            normalizeMoney(input.amount),
        ],
        connection,
    );

    return assertMutation(
        result,
        'Deposit transfer item',
    );
}

export async function persistInitialInstallmentSettlement(
    input,
    connection,
) {
    requireTransaction(connection);

    const amount = normalizeMoney(input.amount);
    const paidAmount = normalizeMoney(input.paidAmount);

    const total = moneyUnits(amount);
    const paid = moneyUnits(paidAmount);

    if (
        total <= 0n ||
        paid <= 0n ||
        paid > total
    ) {
        throw new Error(
            'Invalid installment settlement amount.',
        );
    }

    const status =
        paid === total ? 'paid' : 'partially_paid';

    const result = await executeMutation(
        `UPDATE property_sale_installments
         SET
            paid_amount = ?,
            status = ?,
            paid_at = CASE
                WHEN ? = 'paid'
                THEN UTC_TIMESTAMP(6)
                ELSE NULL
            END
         WHERE id = ?
           AND sale_id = ?
           AND amount = ?
           AND paid_amount = 0
           AND status = 'pending'
           AND paid_at IS NULL`,
        [
            paidAmount,
            status,
            status,
            normalizeDatabaseId(input.installmentId),
            normalizeDatabaseId(input.saleId),
            amount,
        ],
        connection,
    );

    return assertMutation(
        result,
        'Initial installment settlement',
    );
}

export function lockInstallmentAllocationEvidence(
    installmentId,
    connection,
) {
    requireTransaction(connection);

    return queryRows(
        `SELECT
            CAST(id AS CHAR) AS id,
            CAST(payment_id AS CHAR) AS payment_id,
            CAST(allocated_amount AS CHAR)
                AS allocated_amount,
            reversed_at
         FROM payment_allocations
         WHERE sale_installment_id = ?
         ORDER BY id ASC
         LIMIT 10001
         FOR UPDATE`,
        [normalizeDatabaseId(installmentId)],
        connection,
    );
}

export function readTransferTotals(
    transferId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(
                COALESCE(SUM(transferred_amount), 0)
                AS CHAR
            ) AS transferred_amount,
            COUNT(*) AS item_count
         FROM reservation_deposit_transfer_items
         WHERE transfer_id = ?`,
        [normalizeDatabaseId(transferId)],
        connection,
    );
}
