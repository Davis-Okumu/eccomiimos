import {
    queryOne,
    queryRows,
} from '../../database/index.js';

import {
    paginate,
} from '../invoices/finance.shared.js';

const projection = `
    s.public_id AS publicId,
    s.reference,
    s.transaction_type AS transactionType,
    s.status,
    s.agreed_price AS agreedPrice,
    s.discount_amount AS discountAmount,
    s.tax_amount AS taxAmount,
    s.total_amount AS totalAmount,
    s.currency,
    s.agreed_at AS agreedAt,
    s.completed_at AS completedAt,
    s.cancelled_at AS cancelledAt,
    s.created_at AS createdAt,
    p.public_id AS propertyPublicId,
    p.title AS propertyTitle,
    u.public_id AS unitPublicId,
    u.unit_number AS unitNumber,
    c.public_id AS clientPublicId
`;

const joins = `
    FROM property_sales s
    JOIN properties p ON p.id = s.property_id
    JOIN clients c ON c.id = s.client_id
    LEFT JOIN property_units u
        ON u.id = s.property_unit_id
        AND u.property_id = s.property_id
`;

export async function listSales({
    page,
    limit,
    clientId = null,
}) {
    const parameters = [];

    let where = 'WHERE 1 = 1';

    if (clientId !== null) {
        where += ' AND s.client_id = ?';
        parameters.push(clientId);
    }

    return paginate({
        select: `
            SELECT ${projection}
            ${joins}
            ${where}
            ORDER BY s.created_at DESC, s.id DESC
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

export async function findSale(
    publicId,
    clientId = null,
) {
    const parameters = [publicId];

    let where = 'WHERE s.public_id = ?';

    if (clientId !== null) {
        where += ' AND s.client_id = ?';
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT ${projection}
         ${joins}
         ${where}`,
        parameters,
    );
}

export async function listReservations({
    page,
    limit,
    clientId = null,
}) {
    const parameters = [];

    let where = 'WHERE 1 = 1';

    if (clientId !== null) {
        where += ' AND r.client_id = ?';
        parameters.push(clientId);
    }

    const joins = `
        FROM property_reservations r
        JOIN properties p ON p.id = r.property_id
        JOIN clients c ON c.id = r.client_id
        LEFT JOIN property_units u
            ON u.id = r.property_unit_id
            AND u.property_id = r.property_id
    `;

    return paginate({
        select: `
            SELECT
                r.public_id AS publicId,
                r.reference,
                r.status,
                r.deposit_amount AS depositAmount,
                r.currency,
                r.reserved_at AS reservedAt,
                r.expires_at AS expiresAt,
                r.released_at AS releasedAt,
                p.public_id AS propertyPublicId,
                p.title AS propertyTitle,
                u.public_id AS unitPublicId,
                u.unit_number AS unitNumber,
                c.public_id AS clientPublicId
            ${joins}
            ${where}
            ORDER BY r.created_at DESC, r.id DESC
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