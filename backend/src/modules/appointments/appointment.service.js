import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    getAppointmentNotificationEvent,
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
    findAppointment,
    lockAppointment,
} from './appointment.repository.js';

const transitions = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['completed', 'cancelled', 'no_show'],
    completed: [],
    cancelled: [],
    no_show: [],
};

function sqlDate(value) {
    return value.toISOString()
        .slice(0, 23)
        .replace('T', ' ');
}

export function createAppointmentType(input, auth) {
    return withTransaction(async connection => {
        const publicId = randomUUID();

        await executeMutation(
            `INSERT INTO appointment_types (
                public_id,
                code,
                name,
                duration_minutes,
                is_active
             ) VALUES (?, ?, ?, ?, 1)`,
            [
                publicId,
                input.code,
                input.name,
                input.durationMinutes,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'appointments', publicId, 'create',
        );

        return {
            publicId,
            ...input,
        };
    });
}

export function createAppointment(input, auth = null) {
    return withTransaction(async connection => {
        const type = required(await queryOne(
            `SELECT id, duration_minutes
             FROM appointment_types
             WHERE public_id = ?
               AND is_active = 1
             FOR UPDATE`,
            [input.appointmentTypePublicId],
            connection,
        ));

        const start = new Date(input.startsAt);

        if (
            !Number.isFinite(start.getTime()) ||
            start.getTime() <= Date.now() ||
            start.getTime() >
                Date.now() + 366 * 86400000
        ) {
            invalid('startsAt');
        }

        const end = new Date(
            start.getTime() +
            Number(type.duration_minutes) * 60000
        );

        const publicId = randomUUID();
        const appointmentReference = reference('APT');

        const result = await executeMutation(
            `INSERT INTO appointments (
                public_id,
                appointment_type_id,
                client_id,
                reference,
                contact_name,
                contact_email,
                contact_phone,
                starts_at,
                ends_at,
                timezone,
                meeting_mode,
                client_notes,
                status
             ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?,
                'Africa/Nairobi', ?, ?, 'pending'
             )`,
            [
                publicId,
                type.id,
                actorId(auth, 'client'),
                appointmentReference,
                input.contactName,
                input.contactEmail ?? null,
                input.contactPhone ?? null,
                sqlDate(start),
                sqlDate(end),
                input.meetingMode,
                input.clientNotes ?? null,
            ],
            connection,
        );

        await executeMutation(
            `INSERT INTO appointment_history (
                public_id,
                appointment_id,
                change_type,
                new_values,
                administrator_id,
                client_id
             ) VALUES (?, ?, 'created', ?, ?, ?)`,
            [
                randomUUID(),
                result.insertId,
                JSON.stringify({ status: 'pending' }),
                actorId(auth, 'admin'),
                actorId(auth, 'client'),
            ],
            connection,
        );

        await audit(
            connection,
            auth ?? { actorType: 'anonymous' },
            'appointments',
            publicId,
            'create',
        );

        return {
            publicId,
            reference: appointmentReference,
            status: 'pending',
            startsAt: start.toISOString(),
            endsAt: end.toISOString(),
        };
    });
}

async function assertAvailability(
    row,
    administratorId,
    connection,
) {
    required(await queryOne(
        `SELECT id
         FROM administrators
         WHERE id = ?
           AND status = 'active'
           AND archived_at IS NULL
         FOR UPDATE`,
        [administratorId],
        connection,
    ));

    const conflict = await queryOne(
        `SELECT id
         FROM appointments
         WHERE assigned_admin_id = ?
           AND id <> ?
           AND status = 'confirmed'
           AND starts_at < ?
           AND ends_at > ?
         LIMIT 1
         FOR UPDATE`,
        [
            administratorId,
            row.id,
            row.ends_at,
            row.starts_at,
        ],
        connection,
    );

    if (conflict) {
        invalid('appointmentAvailability');
    }
}

export function assignAppointment(publicId, input, auth) {
    return withTransaction(async connection => {
        const row = required(await lockAppointment(
            publicId, null, connection,
        ));

        if (!['pending', 'confirmed'].includes(row.status)) {
            invalid('status');
        }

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

        if (row.status === 'confirmed') {
            await assertAvailability(
                row,
                administrator.id,
                connection,
            );
        }

        await executeMutation(
            `UPDATE appointments
             SET assigned_admin_id = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [administrator.id, row.id],
            connection,
        );

        await audit(
            connection, auth,
            'appointments', publicId, 'update',
        );

        return findAppointment(
            publicId, null, connection,
        );
    });
}

export function updateAppointmentStatus(
    publicId,
    input,
    auth,
) {
    return withTransaction(async connection => {
        const clientId = actorId(auth, 'client');

        const row = required(await lockAppointment(
            publicId,
            clientId,
            connection,
        ));

        if (
            clientId !== null &&
            input.status !== 'cancelled'
        ) {
            invalid('status');
        }

        if (row.status === input.status) {
            return findAppointment(
                publicId, clientId, connection,
            );
        }

        if (!transitions[row.status]?.includes(input.status)) {
            invalid('status');
        }

        if (input.status === 'confirmed') {
            if (!row.assigned_admin_id) {
                invalid('assignedAdministrator');
            }

            const future = await queryOne(
                `SELECT id
                 FROM appointments
                 WHERE id = ?
                   AND starts_at > UTC_TIMESTAMP(6)`,
                [row.id],
                connection,
            );

            if (!future) {
                invalid('startsAt');
            }

            await assertAvailability(
                row,
                row.assigned_admin_id,
                connection,
            );
        }

        if (['completed', 'no_show'].includes(input.status)) {
            const elapsed = await queryOne(
                `SELECT id
                 FROM appointments
                 WHERE id = ?
                   AND ends_at <= UTC_TIMESTAMP(6)`,
                [row.id],
                connection,
            );

            if (!elapsed) {
                invalid('status');
            }
        }

        await executeMutation(
            `UPDATE appointments
             SET status = ?,
                 cancellation_reason = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                input.status,
                input.status === 'cancelled'
                    ? input.reason ?? null
                    : null,
                row.id,
            ],
            connection,
        );

        await executeMutation(
            `INSERT INTO appointment_history (
                public_id,
                appointment_id,
                change_type,
                previous_values,
                new_values,
                administrator_id,
                client_id,
                reason
             ) VALUES (?, ?, 'status', ?, ?, ?, ?, ?)`,
            [
                randomUUID(),
                row.id,
                JSON.stringify({ status: row.status }),
                JSON.stringify({ status: input.status }),
                actorId(auth, 'admin'),
                clientId,
                input.reason ?? null,
            ],
            connection,
        );

        await audit(
            connection, auth,
            'appointments', publicId, 'update',
        );

        // Anonymous/public appointments have no customer
        // inbox recipient and must not be assigned one.
        if (row.client_id !== null && row.client_id !== undefined) {
            await publishBusinessNotification({
                eventName: getAppointmentNotificationEvent(
                    input.status,
                ),
                clientId: row.client_id,
                subjectPublicId: publicId,
            }, connection);
        }

        return findAppointment(
            publicId, clientId, connection,
        );
    });
}