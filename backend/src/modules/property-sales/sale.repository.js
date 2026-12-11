import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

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

function assertAffected(result) {
    if (!result || result.affectedRows !== 1) {
        throw new Error(
            'Sale persistence was not confirmed.',
        );
    }
}

export async function insertSale(
    input,
    connection,
) {
    requireTransaction(connection);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO property_sales (
            public_id,
            property_id,
            property_unit_id,
            client_id,
            reservation_id,
            sales_admin_id,
            reference,
            transaction_type,
            status,
            agreed_price,
            discount_amount,
            tax_amount,
            total_amount,
            currency,
            agreed_at
         ) VALUES (
            ?, ?, ?, ?, ?, ?, ?,
            'sale', 'pending',
            ?, 0, 0, ?, ?,
            UTC_TIMESTAMP(6)
         )`,
        [
            publicId,
            input.propertyId,
            input.unitId,
            input.clientId,
            input.reservationId,
            input.administratorId,
            `SALE-${publicId}`,
            input.agreedAmount,
            input.agreedAmount,
            input.currency,
        ],
        connection,
    );

    assertAffected(result);

    const sale = await queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id
         FROM property_sales
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        connection,
    );

    if (!sale) {
        throw new Error(
            'New sale could not be retrieved.',
        );
    }

    return sale;
}

export async function insertSaleInstallments(
    saleId,
    installments,
    connection,
) {
    requireTransaction(connection);

    for (const installment of installments) {
        const result = await executeMutation(
            `INSERT INTO property_sale_installments (
                public_id,
                sale_id,
                installment_number,
                amount,
                paid_amount,
                due_date,
                status
             ) VALUES (?, ?, ?, ?, 0, ?, 'pending')`,
            [
                randomUUID(),
                saleId,
                installment.installmentNumber,
                installment.amount,
                installment.dueDate,
            ],
            connection,
        );

        assertAffected(result);
    }

    return true;
}

export function markReservationConverted(
    input,
    connection,
) {
    requireTransaction(connection);

    return executeMutation(
        `UPDATE property_reservations
         SET status = 'converted',
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'confirmed'
           AND released_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            input.reservationId,
            input.rowVersion,
        ],
        connection,
    );
}

const SALE_COLUMNS = `
    s.public_id AS publicId,
    s.reference,
    p.public_id AS propertyId,
    u.public_id AS unitId,
    r.public_id AS reservationId,
    s.transaction_type AS transactionType,
    s.status,
    CAST(s.agreed_price AS CHAR) AS agreedPrice,
    CAST(s.discount_amount AS CHAR) AS discountAmount,
    CAST(s.tax_amount AS CHAR) AS taxAmount,
    CAST(s.total_amount AS CHAR) AS totalAmount,
    s.currency,
    s.agreed_at AS agreedAt,
    s.completed_at AS completedAt,
    s.cancelled_at AS cancelledAt,
    CAST(s.row_version AS CHAR) AS rowVersion,
    s.created_at AS createdAt,
    s.updated_at AS updatedAt
`;

const SALE_JOINS = `
    FROM property_sales s
    INNER JOIN properties p
        ON p.id = s.property_id
    INNER JOIN clients c
        ON c.id = s.client_id
    LEFT JOIN property_units u
        ON u.id = s.property_unit_id
       AND u.property_id = s.property_id
    LEFT JOIN property_reservations r
        ON r.id = s.reservation_id
`;

export function findSale(
    publicId,
    clientId,
    connection,
) {
    const ownership = clientId === null
        ? ''
        : 'AND s.client_id = ?';

    const columns = clientId === null
        ? `${SALE_COLUMNS}, c.public_id AS clientId`
        : SALE_COLUMNS;

    return queryOne(
        `SELECT ${columns}
         ${SALE_JOINS}
         WHERE s.public_id = ?
         ${ownership}`,
        clientId === null
            ? [publicId]
            : [publicId, clientId],
        connection,
    );
}

export function listSales(
    clientId,
    pagination,
    connection,
) {
    const ownership = clientId === null
        ? ''
        : 'WHERE s.client_id = ?';

    const columns = clientId === null
        ? `${SALE_COLUMNS}, c.public_id AS clientId`
        : SALE_COLUMNS;

    return queryRows(
        `SELECT ${columns}
         ${SALE_JOINS}
         ${ownership}
         ORDER BY s.id DESC
         LIMIT ? OFFSET ?`,
        clientId === null
            ? [
                pagination.limit,
                pagination.offset,
            ]
            : [
                clientId,
                pagination.limit,
                pagination.offset,
            ],
        connection,
    );
}

export function listSaleInstallments(
    salePublicId,
    clientId,
    connection,
) {
    const ownership = clientId === null
        ? ''
        : 'AND s.client_id = ?';

    return queryRows(
        `SELECT
            i.public_id AS publicId,
            i.installment_number AS installmentNumber,
            CAST(i.amount AS CHAR) AS amount,
            CAST(i.paid_amount AS CHAR) AS paidAmount,
            CAST(
                i.amount - i.paid_amount AS CHAR
            ) AS outstandingAmount,
            DATE_FORMAT(
                i.due_date, '%Y-%m-%d'
            ) AS dueDate,
            i.status,
            i.paid_at AS paidAt,
            (
                i.due_date < UTC_DATE()
                AND i.paid_amount < i.amount
            ) AS isOverdue
         FROM property_sale_installments i
         INNER JOIN property_sales s
            ON s.id = i.sale_id
         WHERE s.public_id = ?
         ${ownership}
         ORDER BY i.installment_number ASC
         LIMIT 121`,
        clientId === null
            ? [salePublicId]
            : [salePublicId, clientId],
        connection,
    );
}

export function lockSaleFinancialSummary(
    saleId,
    connection,
) {
    requireTransaction(connection);

    return queryRows(
        `SELECT
            CAST(id AS CHAR) AS id,
            CAST(amount AS CHAR) AS amount,
            CAST(paid_amount AS CHAR) AS paid_amount,
            status
         FROM property_sale_installments
         WHERE sale_id = ?
         ORDER BY installment_number ASC
         LIMIT 121
         FOR UPDATE`,
        [saleId],
        connection,
    );
}
