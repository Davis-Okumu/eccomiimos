import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    paginate,
    reference,
} from '../invoices/finance.shared.js';

const manualCodes = `
    'mpesa',
    'bank_transfer',
    'cash',
    'cheque',
    'card'
`;

export async function listPaymentMethods() {
    return queryRows(
        `SELECT
            public_id AS publicId,
            code,
            name,
            is_active AS isActive,
            requires_verification AS requiresVerification
         FROM payment_methods
         WHERE code IN (${manualCodes})
         ORDER BY name`,
    );
}

export async function lockPaymentMethod(code, executor) {
    return queryOne(
        `SELECT
            id,
            public_id AS publicId,
            code,
            name,
            is_active AS isActive
         FROM payment_methods
         WHERE code = ?
           AND code IN (${manualCodes})
         FOR UPDATE`,
        [code],
        executor,
    );
}

export async function setPaymentMethodStatus(
    methodId,
    active,
    executor,
) {
    return executeMutation(
        `UPDATE payment_methods
         SET is_active = ?
         WHERE id = ?`,
        [active ? 1 : 0, methodId],
        executor,
    );
}

const projection = `
    p.public_id AS publicId,
    p.reference,
    p.provider_reference AS externalReference,
    pm.code AS methodCode,
    pm.name AS methodName,
    p.amount,
    p.currency,
    p.status,
    p.paid_at AS paidAt,
    p.verified_at AS verifiedAt,
    p.created_at AS createdAt,
    i.public_id AS invoicePublicId,
    i.reference AS invoiceReference,
    pr.receipt_number AS receiptNumber
`;

const joins = `
    FROM payments p
    JOIN payment_methods pm
        ON pm.id = p.payment_method_id
    LEFT JOIN payment_allocations pa
        ON pa.payment_id = p.id
        AND pa.reversed_at IS NULL
    LEFT JOIN online_payment_intents op
        ON op.payment_id = p.id
        AND op.client_id = p.client_id
        AND p.status = 'refunded'
    JOIN invoices i
        ON i.id = COALESCE(
            pa.invoice_id,
            op.invoice_id
        )
        AND i.client_id = p.client_id
    LEFT JOIN payment_receipts pr
        ON pr.payment_id = p.id
`;

export async function listPayments({
    page,
    limit,
    clientId = null,
}) {
    const parameters = [];

    let where = 'WHERE 1 = 1';

    if (clientId !== null) {
        where += ' AND p.client_id = ?';
        parameters.push(clientId);
    }

    return paginate({
        select: `
            SELECT ${projection}
            ${joins}
            ${where}
            ORDER BY p.created_at DESC, p.id DESC
        `,
        count: `
            SELECT COUNT(*) AS total
            ${joins}
            ${where}
        `,
        parameters,
        page,
        limit,
    });
}

export async function findPayment(
    publicId,
    clientId = null,
    executor,
) {
    const parameters = [publicId];

    let where = 'WHERE p.public_id = ?';

    if (clientId !== null) {
        where += ' AND p.client_id = ?';
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT ${projection}
         ${joins}
         ${where}`,
        parameters,
        executor,
    );
}

export async function findReceipt(
    paymentPublicId,
    clientId = null,
    executor,
) {
    const parameters = [paymentPublicId];

    let where = 'WHERE p.public_id = ?';

    if (clientId !== null) {
        where += ' AND p.client_id = ?';
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT
            pr.public_id AS publicId,
            pr.receipt_number AS receiptNumber,
            pr.issued_at AS issuedAt,
            pr.receipt_snapshot AS receipt
         FROM payment_receipts pr
         JOIN payments p ON p.id = pr.payment_id
         ${where}`,
        parameters,
        executor,
    );
}

export async function findDuplicateReference(
    methodId,
    externalReference,
    executor,
) {
    return queryOne(
        `SELECT public_id AS publicId
         FROM payments
         WHERE payment_method_id = ?
           AND provider_reference = ?
         LIMIT 1`,
        [methodId, externalReference],
        executor,
    );
}

export async function insertRecordedPayment({
    invoice,
    method,
    amount,
    externalReference,
    paidAt,
    administratorId,
}, executor) {
    const publicId = randomUUID();
    const paymentReference = reference('PAY');

    const result = await executeMutation(
        `INSERT INTO payments (
            public_id,
            client_id,
            payment_method_id,
            verified_by_admin_id,
            reference,
            provider_reference,
            amount,
            currency,
            status,
            paid_at,
            verified_at
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?,
            'verified',
            COALESCE(?, UTC_TIMESTAMP(6)),
            UTC_TIMESTAMP(6)
        )`,
        [
            publicId,
            invoice.clientId,
            method.id,
            administratorId,
            paymentReference,
            externalReference,
            amount,
            invoice.currency,
            paidAt ?? null,
        ],
        executor,
    );

    await executeMutation(
        `INSERT INTO payment_allocations (
            public_id,
            payment_id,
            invoice_id,
            allocated_amount,
            allocated_by_admin_id
        ) VALUES (?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            result.insertId,
            invoice.id,
            amount,
            administratorId,
        ],
        executor,
    );

    return {
        id: result.insertId,
        publicId,
        reference: paymentReference,
    };
}

export async function insertReceipt({
    payment,
    invoice,
    method,
    amount,
    outstandingAmount,
}, executor) {
    const publicId = randomUUID();
    const receiptNumber = reference('RCT');

    await executeMutation(
        `INSERT INTO payment_receipts (
            public_id,
            payment_id,
            receipt_number,
            issued_at,
            receipt_snapshot
        ) VALUES (?, ?, ?, UTC_TIMESTAMP(6), ?)`,
        [
            publicId,
            payment.id,
            receiptNumber,
            JSON.stringify({
                receiptNumber,
                paymentPublicId: payment.publicId,
                paymentReference: payment.reference,
                invoicePublicId: invoice.publicId,
                method: method.name,
                amount,
                currency: invoice.currency,
                outstandingAmount,
                recordingType: 'manual',
            }),
        ],
        executor,
    );

    return {
        publicId,
        receiptNumber,
    };
}