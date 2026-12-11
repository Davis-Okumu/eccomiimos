import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    randomUUID,
    reference,
    actorId,
    queryOne,
    executeMutation,
    withTransaction,
    required,
    invalid,
    audit,
} from '../enquiries/crm.shared.js';

import {
    calculateQuotation,
} from './quotation.calculation.js';

import {
    findQuotation,
    lockQuotation,
    listQuotationItems,
} from './quotation.repository.js';

function sqlDate(value) {
    const date = new Date(value);

    if (
        !Number.isFinite(date.getTime()) ||
        date.getTime() <= Date.now() ||
        date.getTime() >
            Date.now() + 366 * 86400000
    ) {
        invalid('validUntil');
    }

    return date.toISOString()
        .slice(0, 23)
        .replace('T', ' ');
}

export function createQuotation(input, auth) {
    return withTransaction(async connection => {
        const client = required(await queryOne(
            `SELECT id
             FROM clients
             WHERE public_id = ?
               AND status IN ('active', 'pending')
               AND archived_at IS NULL
             FOR UPDATE`,
            [input.clientPublicId],
            connection,
        ));

        const calculated = calculateQuotation(input.items);
        const publicId = randomUUID();

        const result = await executeMutation(
            `INSERT INTO quotations (
                public_id,
                client_id,
                prepared_by_admin_id,
                reference,
                title,
                status,
                currency,
                subtotal,
                discount_amount,
                tax_amount,
                total_amount,
                terms,
                notes,
                valid_until
             ) VALUES (
                ?, ?, ?, ?, ?, 'draft',
                ?, ?, ?, ?, ?, ?, ?, ?
             )`,
            [
                publicId,
                client.id,
                auth.actorId,
                reference('QUO'),
                input.title,
                input.currency,
                calculated.subtotal,
                calculated.discountAmount,
                calculated.taxAmount,
                calculated.totalAmount,
                input.terms ?? null,
                input.notes ?? null,
                sqlDate(input.validUntil),
            ],
            connection,
        );

        for (const item of calculated.items) {
            await executeMutation(
                `INSERT INTO quotation_items (
                    public_id,
                    quotation_id,
                    description,
                    unit,
                    quantity,
                    unit_price,
                    discount_amount,
                    tax_rate,
                    tax_amount,
                    line_total,
                    sort_order
                 ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                 )`,
                [
                    randomUUID(),
                    result.insertId,
                    item.description,
                    item.unit ?? null,
                    item.quantity,
                    item.unitPrice,
                    item.discountAmount,
                    item.taxRate,
                    item.taxAmount,
                    item.lineTotal,
                    item.sortOrder,
                ],
                connection,
            );
        }

        await audit(
            connection, auth,
            'quotations', publicId, 'create',
        );

        return {
            ...required(await findQuotation(
                publicId, null, connection,
            )),
            items: await listQuotationItems(
                result.insertId, connection,
            ),
        };
    });
}

export function getQuotation(publicId, auth) {
    return withTransaction(async connection => {
        const clientId = actorId(auth, 'client');

        const row = required(await lockQuotation(
            publicId,
            clientId,
            connection,
        ));

        return {
            ...required(await findQuotation(
                publicId,
                clientId,
                connection,
            )),
            items: await listQuotationItems(
                row.id, connection,
            ),
        };
    });
}

export function updateQuotationStatus(
    publicId,
    input,
    auth,
) {
    return withTransaction(async connection => {
        const row = required(await lockQuotation(
            publicId, null, connection,
        ));

        if (row.status === input.status) {
            return findQuotation(
                publicId, null, connection,
            );
        }

        if (
            input.status === 'sent' &&
            row.status !== 'draft'
        ) {
            invalid('status');
        }

        if (
            input.status === 'cancelled' &&
            !['draft', 'sent'].includes(row.status)
        ) {
            invalid('status');
        }

        if (input.status === 'sent') {
            const valid = await queryOne(
                `SELECT id
                 FROM quotations
                 WHERE id = ?
                   AND valid_until > UTC_TIMESTAMP(6)`,
                [row.id],
                connection,
            );

            if (!valid) {
                invalid('validUntil');
            }

            const snapshot = {
                ...required(await findQuotation(
                    publicId, null, connection,
                )),
                items: await listQuotationItems(
                    row.id, connection,
                ),
            };

            await executeMutation(
                `INSERT INTO quotation_revisions (
                    public_id,
                    quotation_id,
                    revision_number,
                    snapshot_json,
                    changed_by_admin_id
                 ) VALUES (?, ?, ?, ?, ?)`,
                [
                    randomUUID(),
                    row.id,
                    row.revision_number,
                    JSON.stringify(snapshot),
                    auth.actorId,
                ],
                connection,
            );
        }

        await executeMutation(
            `UPDATE quotations
             SET status = ?,
                 sent_at = CASE
                    WHEN ? = 'sent'
                    THEN UTC_TIMESTAMP(6)
                    ELSE sent_at
                 END,
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                input.status,
                input.status,
                row.id,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'quotations', publicId, 'update',
        );

        // Draft quotations remain private until issuance.
        if (input.status === 'sent') {
            await publishBusinessNotification({
                eventName:
                    BUSINESS_NOTIFICATION_EVENTS.QUOTATION_ISSUED,

                clientId: row.client_id,
                subjectPublicId: publicId,
                occurrence: `revision-${String(row.revision_number)}`,
            }, connection);
        }

        return findQuotation(
            publicId, null, connection,
        );
    });
}

export function respondToQuotation(
    publicId,
    input,
    auth,
) {
    return withTransaction(async connection => {
        const clientId = actorId(auth, 'client');

        if (clientId === null) {
            invalid('client');
        }

        const row = required(await lockQuotation(
            publicId,
            clientId,
            connection,
        ));

        if (
            row.status !== 'sent' ||
            Number(row.revision_number) !==
                input.revisionNumber
        ) {
            invalid('status');
        }

        const valid = await queryOne(
            `SELECT id
             FROM quotations
             WHERE id = ?
               AND valid_until > UTC_TIMESTAMP(6)`,
            [row.id],
            connection,
        );

        if (!valid) {
            invalid('validUntil');
        }

        await executeMutation(
            `INSERT INTO quotation_responses (
                public_id,
                quotation_id,
                client_id,
                revision_number,
                decision,
                comments,
                responded_at
             ) VALUES (
                ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6)
             )`,
            [
                randomUUID(),
                row.id,
                clientId,
                row.revision_number,
                input.decision,
                input.comments ?? null,
            ],
            connection,
        );

        await executeMutation(
            `UPDATE quotations
             SET status = ?,
                 accepted_at = CASE
                    WHEN ? = 'accepted'
                    THEN UTC_TIMESTAMP(6)
                    ELSE accepted_at
                 END,
                 rejected_at = CASE
                    WHEN ? = 'rejected'
                    THEN UTC_TIMESTAMP(6)
                    ELSE rejected_at
                 END,
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                input.decision,
                input.decision,
                input.decision,
                row.id,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'quotations', publicId, 'update',
        );

        return findQuotation(
            publicId, clientId, connection,
        );
    });
}