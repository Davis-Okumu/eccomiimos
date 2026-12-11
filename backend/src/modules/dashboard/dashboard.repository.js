import {
    queryRows,
    queryOne,
} from '../../database/index.js';

const resources = Object.freeze({
    properties: 'properties',
    clients: 'clients',
    projects: 'projects',
    construction: 'construction_requests',
    enquiries: 'enquiries',
    leads: 'leads',
    appointments: 'appointments',
    quotations: 'quotations',
    invoices: 'invoices',
    payments: 'payments',
    sales: 'property_sales',
    reservations: 'property_reservations',
    documents: 'documents',
    blog: 'blog_posts',
    pages: 'pages',
});

const clientResources = new Set([
    'projects',
    'construction',
    'enquiries',
    'appointments',
    'quotations',
    'invoices',
    'payments',
    'sales',
    'reservations',
]);

function resolveTable(resource) {
    if (!Object.hasOwn(resources, resource)) {
        throw new TypeError(
            'Unsupported dashboard resource.',
        );
    }

    return resources[resource];
}

export async function getStatusCounts(
    resource,
    clientId = null,
) {
    const table = resolveTable(resource);

    const conditions = [];
    const parameters = [];

    if (clientId !== null) {
        if (!clientResources.has(resource)) {
            throw new TypeError(
                'Unsupported client dashboard resource.',
            );
        }

        conditions.push('client_id = ?');
        parameters.push(clientId);
    }

    if (['properties', 'clients', 'blog'].includes(resource)) {
        conditions.push('archived_at IS NULL');
    }

    if (resource === 'documents') {
        conditions.push('archived_at IS NULL');
    }

    if (clientId !== null && resource === 'quotations') {
        conditions.push('sent_at IS NOT NULL');
        conditions.push("status <> 'draft'");
    }

    if (clientId !== null && resource === 'invoices') {
        conditions.push(
            "status IN ('issued', 'partially_paid', 'paid', 'overdue')",
        );
    }

    const where = conditions.length
        ? `WHERE ${conditions.join(' AND ')}`
        : '';

    const rows = await queryRows(
        `SELECT status, COUNT(*) AS total
         FROM ${table}
         ${where}
         GROUP BY status
         ORDER BY status`,
        parameters,
    );

    return {
        total: rows.reduce(
            (sum, row) => sum + Number(row.total),
            0,
        ),
        byStatus: Object.fromEntries(
            rows.map(row => [
                row.status,
                Number(row.total),
            ]),
        ),
    };
}

export function getInvoiceSummary(clientId = null) {
    const parameters = [];

    let scope = '';

    if (clientId !== null) {
        scope = 'AND client_id = ?';
        parameters.push(clientId);
    }

    return queryRows(
        `SELECT
            currency,
            COUNT(*) AS invoiceCount,
            CAST(
                COALESCE(SUM(total_amount), 0)
                AS CHAR
            ) AS invoicedAmount,
            CAST(
                COALESCE(SUM(paid_amount), 0)
                AS CHAR
            ) AS paidAmount,
            CAST(
                COALESCE(
                    SUM(
                        GREATEST(
                            total_amount - paid_amount,
                            0
                        )
                    ),
                    0
                )
                AS CHAR
            ) AS outstandingAmount
         FROM invoices
         WHERE status IN (
             'issued',
             'partially_paid',
             'paid',
             'overdue'
         )
         ${scope}
         GROUP BY currency
         ORDER BY currency`,
        parameters,
    );
}

export function getPaymentSummary(clientId = null) {
    const parameters = [];

    let scope = '';

    if (clientId !== null) {
        scope = 'AND client_id = ?';
        parameters.push(clientId);
    }

    return queryRows(
        `SELECT
            currency,
            COUNT(*) AS paymentCount,
            CAST(
                COALESCE(SUM(amount), 0)
                AS CHAR
            ) AS recordedAmount
         FROM payments
         WHERE status = 'completed'
         ${scope}
         GROUP BY currency
         ORDER BY currency`,
        parameters,
    );
}

export function getUpcomingAppointments(
    clientId = null,
) {
    const parameters = [];

    let scope = '';

    if (clientId !== null) {
        scope = 'AND a.client_id = ?';
        parameters.push(clientId);
    }

    return queryRows(
        `SELECT
            a.public_id AS publicId,
            a.reference,
            a.starts_at AS startsAt,
            a.ends_at AS endsAt,
            a.timezone,
            a.meeting_mode AS meetingMode,
            a.status
         FROM appointments a
         WHERE a.status IN ('pending', 'confirmed')
           AND a.starts_at >= UTC_TIMESTAMP(6)
           ${scope}
         ORDER BY a.starts_at ASC, a.id ASC
         LIMIT 10`,
        parameters,
    );
}

export function getRecentEnquiries(
    clientId = null,
) {
    const parameters = [];

    let scope = '';

    if (clientId !== null) {
        scope = 'WHERE client_id = ?';
        parameters.push(clientId);
    }

    return queryRows(
        `SELECT
            public_id AS publicId,
            reference,
            subject,
            status,
            priority,
            created_at AS createdAt
         FROM enquiries
         ${scope}
         ORDER BY created_at DESC, id DESC
         LIMIT 5`,
        parameters,
    );
}

export function getRecentProperties() {
    return queryRows(
        `SELECT
            public_id AS publicId,
            reference,
            title,
            slug,
            status,
            visibility,
            currency,
            asking_price AS askingPrice,
            created_at AS createdAt
         FROM properties
         WHERE archived_at IS NULL
         ORDER BY created_at DESC, id DESC
         LIMIT 5`,
    );
}

export function getRecentQuotations(
    clientId = null,
) {
    const parameters = [];

    let scope = '';

    if (clientId !== null) {
        scope = `
            WHERE client_id = ?
              AND sent_at IS NOT NULL
              AND status <> 'draft'
        `;

        parameters.push(clientId);
    }

    return queryRows(
        `SELECT
            public_id AS publicId,
            reference,
            title,
            status,
            currency,
            total_amount AS totalAmount,
            valid_until AS validUntil,
            created_at AS createdAt
         FROM quotations
         ${scope}
         ORDER BY created_at DESC, id DESC
         LIMIT 5`,
        parameters,
    );
}

export function getRecentInvoices(
    clientId = null,
) {
    const parameters = [];

    let scope = '';

    if (clientId !== null) {
        scope = `
            WHERE client_id = ?
              AND status IN (
                  'issued',
                  'partially_paid',
                  'paid',
                  'overdue'
              )
        `;

        parameters.push(clientId);
    }

    return queryRows(
        `SELECT
            public_id AS publicId,
            reference,
            status,
            currency,
            total_amount AS totalAmount,
            paid_amount AS paidAmount,
            due_date AS dueDate,
            created_at AS createdAt
         FROM invoices
         ${scope}
         ORDER BY created_at DESC, id DESC
         LIMIT 5`,
        parameters,
    );
}

export async function getClientDocumentSummary(
    clientId,
) {
    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM documents d
         WHERE d.status = 'active'
           AND d.visibility = 'private'
           AND d.archived_at IS NULL
           AND (
               d.expiry_date IS NULL
               OR d.expiry_date >= UTC_DATE()
           )
           AND EXISTS (
               SELECT 1
               FROM document_access_grants g
               WHERE g.document_id = d.id
                 AND g.client_id = ?
                 AND g.revoked_at IS NULL
                 AND (
                     g.expires_at IS NULL
                     OR g.expires_at > UTC_TIMESTAMP(6)
                 )
           )`,
        [clientId],
    );

    return {
        total: Number(row?.total ?? 0),
    };
}

export function getRecentClientDocuments(clientId) {
    return queryRows(
        `SELECT
            d.public_id AS publicId,
            d.title,
            d.document_type AS documentType,
            d.created_at AS createdAt
         FROM documents d
         WHERE d.status = 'active'
           AND d.visibility = 'private'
           AND d.archived_at IS NULL
           AND (
               d.expiry_date IS NULL
               OR d.expiry_date >= UTC_DATE()
           )
           AND EXISTS (
               SELECT 1
               FROM document_access_grants g
               WHERE g.document_id = d.id
                 AND g.client_id = ?
                 AND g.revoked_at IS NULL
                 AND (
                     g.expires_at IS NULL
                     OR g.expires_at > UTC_TIMESTAMP(6)
                 )
           )
         ORDER BY d.created_at DESC, d.id DESC
         LIMIT 5`,
        [clientId],
    );
}
