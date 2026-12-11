import {
    queryRows,
    queryOne,
    paginate,
} from '../enquiries/crm.shared.js';

const fields = `
    a.public_id AS publicId,
    a.reference,
    t.public_id AS appointmentTypePublicId,
    t.name AS appointmentType,
    a.contact_name AS contactName,
    a.contact_email AS contactEmail,
    a.contact_phone AS contactPhone,
    a.starts_at AS startsAt,
    a.ends_at AS endsAt,
    a.timezone,
    a.meeting_mode AS meetingMode,
    a.meeting_location AS meetingLocation,
    a.meeting_url AS meetingUrl,
    a.status,
    a.client_notes AS clientNotes,
    a.cancellation_reason AS cancellationReason,
    a.created_at AS createdAt,
    a.updated_at AS updatedAt
`;

export function listAppointmentTypes() {
    return queryRows(
        `SELECT
            public_id AS publicId,
            code,
            name,
            duration_minutes AS durationMinutes
         FROM appointment_types
         WHERE is_active = 1
         ORDER BY name ASC`
    );
}

export function listAppointments(
    filters,
    clientId = null,
) {
    const conditions = ['1 = 1'];
    const parameters = [];

    if (clientId !== null) {
        conditions.push('a.client_id = ?');
        parameters.push(clientId);
    }

    if (filters.status) {
        conditions.push('a.status = ?');
        parameters.push(filters.status);
    }

    const where = conditions.join(' AND ');

    return paginate(
        `SELECT ${fields}
         FROM appointments a
         JOIN appointment_types t
            ON t.id = a.appointment_type_id
         WHERE ${where}
         ORDER BY a.starts_at DESC, a.id DESC`,

        `SELECT COUNT(*) AS total
         FROM appointments a
         WHERE ${where}`,

        parameters,
        filters,
    );
}

export function findAppointment(
    publicId,
    clientId = null,
    connection,
) {
    const parameters = [publicId];

    let ownership = '';

    if (clientId !== null) {
        ownership = 'AND a.client_id = ?';
        parameters.push(clientId);
    }

    return queryOne(
        `SELECT ${fields}
         FROM appointments a
         JOIN appointment_types t
            ON t.id = a.appointment_type_id
         WHERE a.public_id = ?
         ${ownership}`,
        parameters,
        connection,
    );
}

export function lockAppointment(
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
        `SELECT
            id,
            status,
            client_id,
            assigned_admin_id,
            starts_at,
            ends_at
         FROM appointments
         WHERE public_id = ?
         ${ownership}
         FOR UPDATE`,
        parameters,
        connection,
    );
}