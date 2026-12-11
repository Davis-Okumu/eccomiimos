import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    paginate,
    reference,
} from './finance.shared.js';

const projection = `
    i.public_id AS publicId,
    i.reference,
    c.public_id AS clientPublicId,
    i.invoice_type AS invoiceType,
    i.status,
    i.currency,
    i.subtotal,
    i.discount_amount AS discountAmount,
    i.tax_amount AS taxAmount,
    i.total_amount AS totalAmount,
    i.paid_amount AS paidAmount,
    (i.total_amount - i.paid_amount) AS outstandingAmount,
    DATE_FORMAT(i.issue_date, '%Y-%m-%d') AS issueDate,
    DATE_FORMAT(i.due_date, '%Y-%m-%d') AS dueDate,
    i.issued_at AS issuedAt,
    i.created_at AS createdAt
`;

export async function listInvoices({
    page,
    limit,
    clientId = null,
}) {
    const parameters = [];

    let where = 'WHERE 1 = 1';

    if (clientId !== null) {
        where += `
            AND i.client_id = ?
            AND i.status IN (
                'issued',
                'partially_paid',
                'paid',
                'overdue'
            )
        `;

        parameters.push(clientId);
    }

    return paginate({
        select: `
            SELECT ${projection}
            FROM invoices i
            JOIN clients c ON c.id = i.client_id
            ${where}
            ORDER BY i.created_at DESC, i.id DESC
        `,
        count: `
            SELECT COUNT(*) AS total
            FROM invoices i
            ${where}
        `,
        parameters,
        page,
        limit,
    });
}

export async function findInvoice(
    publicId,
    clientId = null,
    executor,
) {
    const parameters = [publicId];

    let where = 'WHERE i.public_id = ?';

    if (clientId !== null) {
        where += `
            AND i.client_id = ?
            AND i.status IN (
                'issued',
                'partially_paid',
                'paid',
                'overdue'
            )
        `;

        parameters.push(clientId);
    }

    const invoice = await queryOne(
        `SELECT
            ${projection},
            i.billing_snapshot AS billingSnapshot,
            i.notes
         FROM invoices i
         JOIN clients c ON c.id = i.client_id
         ${where}`,
        parameters,
        executor,
    );

    if (!invoice) {
        return null;
    }

    const items = await queryRows(
        `SELECT
            ii.public_id AS publicId,
            ii.description,
            ii.quantity,
            ii.unit_price AS unitPrice,
            ii.discount_amount AS discountAmount,
            ii.tax_rate_percent AS taxRate,
            ii.tax_amount AS taxAmount,
            ii.line_total AS lineTotal
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE i.public_id = ?
         ORDER BY ii.id`,
        [publicId],
        executor,
    );

    return {
        ...invoice,
        items,
    };
}

export async function lockInvoice(publicId, executor) {
    return queryOne(
        `SELECT
            id,
            public_id AS publicId,
            client_id AS clientId,
            status,
            currency,
            total_amount AS totalAmount,
            paid_amount AS paidAmount,
            DATE_FORMAT(due_date, '%Y-%m-%d') AS dueDate,
            property_sale_id AS propertySaleId
         FROM invoices
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function insertInvoice({
    input,
    client,
    calculated,
    administratorId,
}, executor) {
    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO invoices (
            public_id,
            client_id,
            created_by_admin_id,
            reference,
            invoice_type,
            status,
            currency,
            subtotal,
            discount_amount,
            tax_amount,
            total_amount,
            paid_amount,
            billing_snapshot,
            due_date,
            notes
        ) VALUES (
            ?, ?, ?, ?, ?, 'draft',
            ?, ?, ?, ?, ?, 0, ?, ?, ?
        )`,
        [
            publicId,
            client.id,
            administratorId,
            reference('INV'),
            input.invoiceType,
            input.currency,
            calculated.subtotal,
            calculated.discountAmount,
            calculated.taxAmount,
            calculated.totalAmount,
            JSON.stringify({
                firstName: client.firstName,
                lastName: client.lastName,
                email: client.email,
                phone: client.phone,
                companyName: client.companyName,
            }),
            input.dueDate ?? null,
            input.notes ?? null,
        ],
        executor,
    );

    for (const item of calculated.items) {
        await executeMutation(
            `INSERT INTO invoice_items (
                public_id,
                invoice_id,
                description,
                quantity,
                unit_price,
                discount_amount,
                tax_rate_percent,
                tax_amount,
                line_total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                randomUUID(),
                result.insertId,
                item.description,
                item.quantity,
                item.unitPrice,
                item.discountAmount,
                item.taxRate,
                item.taxAmount,
                item.lineTotal,
            ],
            executor,
        );
    }

    await insertInvoiceHistory({
        invoiceId: result.insertId,
        administratorId,
        previousStatus: null,
        newStatus: 'draft',
        reason: 'Invoice created.',
    }, executor);

    return publicId;
}

export async function insertInvoiceHistory({
    invoiceId,
    administratorId,
    previousStatus,
    newStatus,
    reason,
}, executor) {
    await executeMutation(
        `INSERT INTO invoice_status_history (
            public_id,
            invoice_id,
            administrator_id,
            previous_status,
            new_status,
            reason
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            invoiceId,
            administratorId,
            previousStatus,
            newStatus,
            reason,
        ],
        executor,
    );
}

export async function markInvoiceIssued(
    invoiceId,
    issueDate,
    executor,
) {
    return executeMutation(
        `UPDATE invoices
         SET status = 'issued',
             issue_date = COALESCE(?, UTC_DATE()),
             issued_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND status = 'draft'`,
        [issueDate ?? null, invoiceId],
        executor,
    );
}

export async function updateInvoiceBalance({
    invoiceId,
    paidAmount,
    status,
}, executor) {
    return executeMutation(
        `UPDATE invoices
         SET paid_amount = ?,
             status = ?,
             row_version = row_version + 1
         WHERE id = ?`,
        [paidAmount, status, invoiceId],
        executor,
    );
}