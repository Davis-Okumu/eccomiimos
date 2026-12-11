import {
    randomUUID,
    reference,
    queryOne,
    executeMutation,
    withTransaction,
    required,
    invalid,
    audit,
} from '../enquiries/crm.shared.js';

import {
    findLead,
    lockLead,
    listLeadActivities,
} from './lead.repository.js';

const transitions = {
    pending: ['contacted', 'lost'],
    contacted: ['qualified', 'lost'],
    qualified: ['negotiating', 'converted', 'lost'],
    negotiating: ['converted', 'lost'],
    converted: [],
    lost: [],
};

export function createLead(input, auth) {
    return withTransaction(async connection => {
        const publicId = randomUUID();

        const result = await executeMutation(
            `INSERT INTO leads (
                public_id,
                reference,
                contact_name,
                email,
                phone,
                interest_type,
                priority,
                status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                publicId,
                reference('LEAD'),
                input.contactName,
                input.contactEmail ?? null,
                input.contactPhone ?? null,
                input.interestType,
                input.priority,
            ],
            connection,
        );

        await executeMutation(
            `INSERT INTO lead_status_history (
                public_id,
                lead_id,
                administrator_id,
                new_status
             ) VALUES (?, ?, ?, 'pending')`,
            [
                randomUUID(),
                result.insertId,
                auth.actorId,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'leads', publicId, 'create',
        );

        return findLead(publicId, connection);
    });
}

export function getLead(publicId) {
    return withTransaction(async connection => {
        const row = required(await lockLead(
            publicId, connection,
        ));

        const lead = required(await findLead(
            publicId, connection,
        ));

        return {
            ...lead,
            activities: await listLeadActivities(
                row.id, connection,
            ),
        };
    });
}

export function updateLeadStatus(publicId, input, auth) {
    return withTransaction(async connection => {
        const row = required(await lockLead(
            publicId, connection,
        ));

        if (row.status === input.status) {
            return findLead(publicId, connection);
        }

        if (!transitions[row.status]?.includes(input.status)) {
            invalid('status');
        }

        await executeMutation(
            `UPDATE leads
             SET status = ?,
                 converted_at = CASE
                    WHEN ? = 'converted'
                    THEN UTC_TIMESTAMP(6)
                    ELSE converted_at
                 END,
                 lost_reason = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                input.status,
                input.status,
                input.status === 'lost'
                    ? input.reason
                    : null,
                row.id,
            ],
            connection,
        );

        await executeMutation(
            `INSERT INTO lead_status_history (
                public_id,
                lead_id,
                administrator_id,
                previous_status,
                new_status,
                reason
             ) VALUES (?, ?, ?, ?, ?, ?)`,
            [
                randomUUID(),
                row.id,
                auth.actorId,
                row.status,
                input.status,
                input.reason ?? null,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'leads', publicId, 'update',
        );

        return findLead(publicId, connection);
    });
}

export function assignLead(publicId, input, auth) {
    return withTransaction(async connection => {
        const row = required(await lockLead(
            publicId, connection,
        ));

        if (['converted', 'lost'].includes(row.status)) {
            invalid('status');
        }

        let administratorId = null;

        if (input.administratorPublicId !== null) {
            const administrator = required(await queryOne(
                `SELECT id
                 FROM administrators
                 WHERE public_id = ?
                   AND status = 'active'
                   AND archived_at IS NULL
                 FOR UPDATE`,
                [input.administratorPublicId],
                connection,
            ));

            administratorId = administrator.id;
        }

        await executeMutation(
            `UPDATE leads
             SET assigned_admin_id = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [administratorId, row.id],
            connection,
        );

        await audit(
            connection, auth,
            'leads', publicId, 'update',
        );

        return findLead(publicId, connection);
    });
}

export function addLeadActivity(publicId, input, auth) {
    return withTransaction(async connection => {
        const row = required(await lockLead(
            publicId, connection,
        ));

        const activityId = randomUUID();

        await executeMutation(
            `INSERT INTO lead_activities (
                public_id,
                lead_id,
                administrator_id,
                activity_type,
                subject,
                notes,
                occurred_at
             ) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))`,
            [
                activityId,
                row.id,
                auth.actorId,
                input.activityType,
                input.subject,
                input.notes ?? null,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'leads', publicId, 'update',
        );

        return { publicId: activityId };
    });
}