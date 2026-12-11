import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
    normalizeMoney,
} from './commercial.policy.js';

import {
    lockTransferInstallments,
    lockInstallmentAllocationEvidence,
    insertReplacementAllocation,
} from './reservation.deposit.transfer.repository.js';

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

export function findInstallmentSaleLocator(
    salePublicId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(s.id AS CHAR) AS sale_id,
            p.public_id AS property_public_id
         FROM property_sales s
         INNER JOIN properties p
            ON p.id = s.property_id
         WHERE s.public_id = ?`,
        [normalizePublicId(salePublicId)],
        connection,
    );
}

export function lockInstallmentSale(
    salePublicId,
    propertyId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(property_unit_id AS CHAR)
                AS property_unit_id,
            CAST(client_id AS CHAR) AS client_id,
            CAST(reservation_id AS CHAR)
                AS reservation_id,
            CAST(total_amount AS CHAR)
                AS total_amount,
            CAST(row_version AS CHAR)
                AS row_version,
            currency,
            status,
            transaction_type,
            completed_at,
            cancelled_at
         FROM property_sales
         WHERE public_id = ?
           AND property_id = ?
         FOR UPDATE`,
        [
            normalizePublicId(salePublicId),
            normalizeDatabaseId(propertyId),
        ],
        connection,
    );
}

export function lockSaleInstallmentSchedule(
    saleId,
    connection,
) {
    return lockTransferInstallments(
        saleId,
        connection,
    );
}

export function lockSaleInstallmentEvidence(
    installmentId,
    connection,
) {
    return lockInstallmentAllocationEvidence(
        installmentId,
        connection,
    );
}

export function insertInstallmentPaymentAllocation(
    input,
    connection,
) {
    return insertReplacementAllocation(
        input,
        connection,
    );
}

export async function persistInstallmentPayment(
    input,
    connection,
) {
    requireTransaction(connection);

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
           AND paid_amount = ?
           AND status = ?
           AND paid_at IS NULL
           AND ? <= amount`,
        [
            normalizeMoney(input.nextPaidAmount),
            input.nextStatus,
            input.nextStatus,
            normalizeDatabaseId(input.installmentId),
            normalizeDatabaseId(input.saleId),
            normalizeMoney(input.installmentAmount),
            normalizeMoney(input.previousPaidAmount),
            input.previousStatus,
            normalizeMoney(input.nextPaidAmount),
        ],
        connection,
    );

    return assertMutation(
        result,
        'Installment payment',
    );
}

export async function bumpInstallmentSaleVersion(
    saleId,
    expectedVersion,
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `UPDATE property_sales
         SET row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'pending'
           AND completed_at IS NULL
           AND cancelled_at IS NULL`,
        [
            normalizeDatabaseId(saleId),
            normalizeDatabaseId(expectedVersion),
        ],
        connection,
    );

    return assertMutation(
        result,
        'Sale financial version',
    );
}
