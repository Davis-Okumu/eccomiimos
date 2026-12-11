import {
    queryOne,
    paginate,
} from './construction.shared.js';

const fields = `
    r.public_id AS publicId,
    r.reference,
    r.contact_name AS contactName,
    r.contact_email AS contactEmail,
    r.contact_phone AS contactPhone,
    r.project_title AS projectTitle,
    r.requirements,
    r.budget_min AS budgetMin,
    r.budget_max AS budgetMax,
    r.currency,
    r.site_address AS siteAddress,
    r.preferred_start_date AS preferredStartDate,
    r.status,
    r.created_at AS createdAt,
    s.public_id AS servicePublicId,
    s.name AS serviceName
`;

const joins = `
    FROM construction_requests r
    JOIN services s ON s.id = r.service_id
`;

export function listRequests(query, clientId = null) {
    const conditions = ['1 = 1'];
    const parameters = [];

    if (clientId !== null) {
        conditions.push('r.client_id = ?');
        parameters.push(clientId);
    }

    if (query.status) {
        conditions.push('r.status = ?');
        parameters.push(query.status);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    return paginate(
        `SELECT ${fields} ${joins} ${where}
         ORDER BY r.id DESC`,
        `SELECT COUNT(*) AS total ${joins} ${where}`,
        parameters,
        query,
    );
}

export function findRequest(
    publicId,
    clientId = null,
    connection,
) {
    const parameters = [publicId];

    if (clientId !== null) {
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT ${fields}
         ${joins}
         WHERE r.public_id = ?
         ${clientId !== null ? 'AND r.client_id = ?' : ''}`,
        parameters,
        connection,
    );
}
