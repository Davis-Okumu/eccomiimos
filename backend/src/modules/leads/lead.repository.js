import {
    queryOne,
    queryRows,
    paginate,
} from '../enquiries/crm.shared.js';

const fields = `
    l.public_id AS publicId,
    l.reference,
    l.contact_name AS contactName,
    l.email,
    l.phone,
    l.interest_type AS interestType,
    l.status,
    l.priority,
    l.next_follow_up_at AS nextFollowUpAt,
    l.converted_at AS convertedAt,
    l.lost_reason AS lostReason,
    a.public_id AS assignedAdministratorPublicId,
    l.created_at AS createdAt,
    l.updated_at AS updatedAt
`;

export function listLeads(filters) {
    const parameters = [];
    let where = '1 = 1';

    if (filters.status) {
        where = 'l.status = ?';
        parameters.push(filters.status);
    }

    return paginate(
        `SELECT ${fields}
         FROM leads l
         LEFT JOIN administrators a
            ON a.id = l.assigned_admin_id
         WHERE ${where}
         ORDER BY l.created_at DESC, l.id DESC`,

        `SELECT COUNT(*) AS total
         FROM leads l
         WHERE ${where}`,

        parameters,
        filters,
    );
}

export function findLead(publicId, connection) {
    return queryOne(
        `SELECT ${fields}
         FROM leads l
         LEFT JOIN administrators a
            ON a.id = l.assigned_admin_id
         WHERE l.public_id = ?`,
        [publicId],
        connection,
    );
}

export function lockLead(publicId, connection) {
    return queryOne(
        `SELECT id, status
         FROM leads
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        connection,
    );
}

export function listLeadActivities(id, connection) {
    return queryRows(
        `SELECT
            public_id AS publicId,
            activity_type AS activityType,
            subject,
            notes,
            occurred_at AS occurredAt
         FROM lead_activities
         WHERE lead_id = ?
         ORDER BY occurred_at DESC, id DESC
         LIMIT 500`,
        [id],
        connection,
    );
}