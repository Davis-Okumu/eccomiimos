import {
    queryOne,
    queryRows,
    paginate,
} from '../enquiries/crm.shared.js';

const fields = `
    q.public_id AS publicId,
    q.reference,
    c.public_id AS clientPublicId,
    q.title,
    q.status,
    q.currency,
    q.subtotal,
    q.discount_amount AS discountAmount,
    q.tax_amount AS taxAmount,
    q.total_amount AS totalAmount,
    q.revision_number AS revisionNumber,
    q.terms,
    q.valid_until AS validUntil,
    q.sent_at AS sentAt,
    q.accepted_at AS acceptedAt,
    q.rejected_at AS rejectedAt,
    q.created_at AS createdAt,
    q.updated_at AS updatedAt
`;

function ownership(clientId, parameters) {
    if (clientId === null) {
        return '';
    }

    parameters.push(clientId);

    return `
        AND q.client_id = ?
        AND q.sent_at IS NOT NULL
        AND q.status <> 'draft'
    `;
}

export function listQuotations(
    filters,
    clientId = null,
) {
    const parameters = [];

    let where = '1 = 1';

    where += ownership(clientId, parameters);

    if (filters.status) {
        where += ' AND q.status = ?';
        parameters.push(filters.status);
    }

    return paginate(
        `SELECT ${fields}
         FROM quotations q
         JOIN clients c ON c.id = q.client_id
         WHERE ${where}
         ORDER BY q.created_at DESC, q.id DESC`,

        `SELECT COUNT(*) AS total
         FROM quotations q
         WHERE ${where}`,

        parameters,
        filters,
    );
}

export function findQuotation(
    publicId,
    clientId = null,
    connection,
) {
    const parameters = [publicId];
    const scope = ownership(clientId, parameters);

    return queryOne(
        `SELECT
            ${fields}
            ${clientId === null ? ', q.notes' : ''}
         FROM quotations q
         JOIN clients c ON c.id = q.client_id
         WHERE q.public_id = ?
         ${scope}`,
        parameters,
        connection,
    );
}

export function lockQuotation(
    publicId,
    clientId,
    connection,
) {
    const parameters = [publicId];
    const scope = ownership(clientId, parameters);

    return queryOne(
        `SELECT
            q.id,
            q.client_id,
            q.status,
            q.revision_number,
            q.valid_until,
            q.sent_at
         FROM quotations q
         WHERE q.public_id = ?
         ${scope}
         FOR UPDATE`,
        parameters,
        connection,
    );
}

export function listQuotationItems(id, connection) {
    return queryRows(
        `SELECT
            public_id AS publicId,
            description,
            unit,
            quantity,
            unit_price AS unitPrice,
            discount_amount AS discountAmount,
            tax_rate AS taxRate,
            tax_amount AS taxAmount,
            line_total AS lineTotal,
            sort_order AS sortOrder
         FROM quotation_items
         WHERE quotation_id = ?
         ORDER BY sort_order ASC, id ASC`,
        [id],
        connection,
    );
}