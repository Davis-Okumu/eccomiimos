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
} from './crm.shared.js';

import {
    findEnquiry,
    lockEnquiry,
    listMessages,
} from './enquiry.repository.js';

const transitions = {
    pending: ['in_progress', 'resolved', 'closed'],
    in_progress: ['resolved', 'closed'],
    resolved: ['in_progress', 'closed'],
    closed: [],
};

export function createEnquiry(input, auth = null) {
    return withTransaction(async connection => {
        const publicId = randomUUID();
        const enquiryReference = reference('ENQ');
        const clientId = actorId(auth, 'client');

        const result = await executeMutation(
            `INSERT INTO enquiries (
                public_id,
                client_id,
                reference,
                contact_name,
                contact_email,
                contact_phone,
                enquiry_type,
                subject,
                message,
                priority,
                status
             ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?,
                'normal', 'pending'
             )`,
            [
                publicId,
                clientId,
                enquiryReference,
                input.contactName,
                input.contactEmail ?? null,
                input.contactPhone ?? null,
                input.enquiryType,
                input.subject,
                input.message,
            ],
            connection,
        );

        await executeMutation(
            `INSERT INTO enquiry_status_history (
                public_id,
                enquiry_id,
                new_status
             ) VALUES (?, ?, 'pending')`,
            [randomUUID(), result.insertId],
            connection,
        );

        await audit(
            connection,
            auth ?? { actorType: 'anonymous' },
            'enquiries',
            publicId,
            'create',
        );

        return {
            publicId,
            reference: enquiryReference,
            status: 'pending',
        };
    });
}

export function getEnquiry(publicId, auth) {
    return withTransaction(async connection => {
        const clientId = actorId(auth, 'client');

        const row = required(await lockEnquiry(
            publicId,
            clientId,
            connection,
        ));

        const enquiry = required(await findEnquiry(
            publicId,
            clientId,
            connection,
        ));

        const messages = await listMessages(
            row.id,
            auth.actorType === 'admin',
            connection,
        );

        return { ...enquiry, messages };
    });
}

export function updateEnquiryStatus(
    publicId,
    input,
    auth,
) {
    return withTransaction(async connection => {
        const row = required(await lockEnquiry(
            publicId,
            null,
            connection,
        ));

        if (row.status === input.status) {
            return findEnquiry(
                publicId, null, connection,
            );
        }

        if (!transitions[row.status]?.includes(input.status)) {
            invalid('status');
        }

        await executeMutation(
            `UPDATE enquiries
             SET status = ?,
                 resolved_at = CASE
                    WHEN ? = 'resolved'
                    THEN UTC_TIMESTAMP(6)
                    WHEN ? = 'in_progress'
                    THEN NULL
                    ELSE resolved_at
                 END,
                 closed_at = CASE
                    WHEN ? = 'closed'
                    THEN UTC_TIMESTAMP(6)
                    ELSE closed_at
                 END,
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                input.status,
                input.status,
                input.status,
                input.status,
                row.id,
            ],
            connection,
        );

        await executeMutation(
            `INSERT INTO enquiry_status_history (
                public_id,
                enquiry_id,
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
            'enquiries', publicId, 'update',
        );

        return findEnquiry(
            publicId, null, connection,
        );
    });
}

export function assignEnquiry(publicId, input, auth) {
    return withTransaction(async connection => {
        const row = required(await lockEnquiry(
            publicId, null, connection,
        ));

        if (row.status === 'closed') {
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
            `UPDATE enquiries
             SET assigned_admin_id = ?,
                 priority = COALESCE(?, priority),
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                administratorId,
                input.priority ?? null,
                row.id,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'enquiries', publicId, 'update',
        );

        return findEnquiry(
            publicId, null, connection,
        );
    });
}

export function addEnquiryMessage(
    publicId,
    input,
    auth,
) {
    return withTransaction(async connection => {
        const clientId = actorId(auth, 'client');
        const administratorId = actorId(auth, 'admin');

        const row = required(await lockEnquiry(
            publicId,
            clientId,
            connection,
        ));

        if (row.status === 'closed') {
            invalid('status');
        }

        const messageId = randomUUID();

        const isInternal =
            administratorId !== null &&
            input.isInternal === true;

        await executeMutation(
            `INSERT INTO enquiry_messages (
                public_id,
                enquiry_id,
                sender_admin_id,
                sender_client_id,
                sender_type,
                body,
                is_internal
             ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                messageId,
                row.id,
                administratorId,
                clientId,
                administratorId !== null
                    ? 'admin'
                    : 'client',
                input.body,
                isInternal ? 1 : 0,
            ],
            connection,
        );

        if (administratorId !== null && !isInternal) {
            await executeMutation(
                `UPDATE enquiries
                 SET first_response_at = COALESCE(
                    first_response_at,
                    UTC_TIMESTAMP(6)
                 ),
                 row_version = row_version + 1
                 WHERE id = ?`,
                [row.id],
                connection,
            );
        }

        await audit(
            connection, auth,
            'enquiries', publicId, 'update',
        );

        return { publicId: messageId };
    });
}