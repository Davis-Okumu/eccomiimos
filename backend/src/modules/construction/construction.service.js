import {
    randomUUID,
    reference,
    queryOne,
    executeMutation,
    withTransaction,
    required,
    invalid,
    audit,
} from './construction.shared.js';

import {
    findRequest,
} from './construction.repository.js';

const transitions = {
    pending: ['contacted', 'under_review', 'cancelled'],
    contacted: ['under_review', 'quoted', 'declined', 'cancelled'],
    under_review: ['quoted', 'declined', 'cancelled'],
    quoted: ['accepted', 'declined', 'cancelled'],
    accepted: ['completed', 'cancelled'],
    declined: [],
    cancelled: [],
    completed: [],
};

export function createRequest(input, auth = null) {
    return withTransaction(async connection => {
        const service = required(await queryOne(
            `SELECT s.id
             FROM services s
             JOIN service_categories c ON c.id = s.category_id
             WHERE s.public_id = ?
               AND s.status = 'published'
               AND s.archived_at IS NULL
               AND s.published_at <= UTC_TIMESTAMP(6)
               AND c.is_active = 1
             FOR UPDATE`,
            [input.servicePublicId],
            connection,
        ));

        const publicId = randomUUID();
        const requestReference = reference('CON');

        const clientId = auth?.actorType === 'client'
            ? auth.actorId
            : null;

        await executeMutation(
            `INSERT INTO construction_requests (
                public_id, client_id, service_id,
                reference, contact_name, contact_email,
                contact_phone, project_title, requirements,
                budget_min, budget_max, currency,
                site_address, preferred_start_date
             ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
             )`,
            [
                publicId,
                clientId,
                service.id,
                requestReference,
                input.contactName,
                input.contactEmail ?? null,
                input.contactPhone ?? null,
                input.projectTitle,
                input.requirements,
                input.budgetMin ?? null,
                input.budgetMax ?? null,
                input.currency,
                input.siteAddress ?? null,
                input.preferredStartDate ?? null,
            ],
            connection,
        );

        if (clientId !== null) {
            await audit(
                connection, auth,
                'construction', publicId, 'create',
            );
        }

        return {
            publicId,
            reference: requestReference,
            status: 'pending',
        };
    });
}

export function updateRequestStatus(publicId, status, auth) {
    return withTransaction(async connection => {
        const current = required(await queryOne(
            `SELECT id, status
             FROM construction_requests
             WHERE public_id = ?
             FOR UPDATE`,
            [publicId],
            connection,
        ));

        if (current.status === status) {
            return findRequest(publicId, null, connection);
        }

        if (!transitions[current.status]?.includes(status)) {
            invalid('status');
        }

        await executeMutation(
            `UPDATE construction_requests
             SET status = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [status, current.id],
            connection,
        );

        await audit(
            connection, auth,
            'construction', publicId, 'update',
        );

        return findRequest(publicId, null, connection);
    });
}
