import {
    queryOne,
    queryRows,
    paginate,
} from './crm.shared.js';

const fields = `
    e.public_id AS publicId,
    e.reference,
    e.contact_name AS contactName,
    e.contact_email AS contactEmail,
    e.contact_phone AS contactPhone,
    e.enquiry_type AS enquiryType,
    e.subject,
    e.message,
    e.priority,
    e.status,
    e.first_response_at AS firstResponseAt,
    e.resolved_at AS resolvedAt,
    e.closed_at AS closedAt,
    e.created_at AS createdAt,
    e.updated_at AS updatedAt
`;

export function listEnquiries(
    filters,
    clientId = null,
) {
    const conditions = ['1 = 1'];
    const parameters = [];

    if (clientId !== null) {
        conditions.push('e.client_id = ?');
        parameters.push(clientId);
    }

    if (filters.status) {
        conditions.push('e.status = ?');
        parameters.push(filters.status);
    }

    const where = conditions.join(' AND ');

    return paginate(
        `SELECT ${fields}
         FROM enquiries e
         WHERE ${where}
         ORDER BY e.created_at DESC, e.id DESC`,

        `SELECT COUNT(*) AS total
         FROM enquiries e
         WHERE ${where}`,

        parameters,
        filters,
    );
}

export function findEnquiry(
    publicId,
    clientId = null,
    connection,
) {
    const parameters = [publicId];

    let ownership = '';

    if (clientId !== null) {
        ownership = 'AND e.client_id = ?';
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT ${fields}
         FROM enquiries e
         WHERE e.public_id = ?
         ${ownership}`,
        parameters,
        connection,
    );
}

export function lockEnquiry(
    publicId,
    clientId,
    connection,
) {
    const parameters = [publicId];

    let ownership = '';

    if (clientId !== null) {
        ownership = 'AND client_id = ?';
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT id, client_id, status
         FROM enquiries
         WHERE public_id = ?
         ${ownership}
         FOR UPDATE`,
        parameters,
        connection,
    );
}

export function listMessages(
    enquiryId,
    includeInternal,
    connection,
) {
    return queryRows(
        `SELECT
            public_id AS publicId,
            sender_type AS senderType,
            body,
            is_internal AS isInternal,
            created_at AS createdAt
         FROM enquiry_messages
         WHERE enquiry_id = ?
         ${includeInternal ? '' : 'AND is_internal = 0'}
         ORDER BY created_at ASC, id ASC
         LIMIT 500`,
        [enquiryId],
        connection,
    );
}