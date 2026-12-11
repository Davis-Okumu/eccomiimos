import {
    ensureSeedRow,
} from '../seed.helpers.js';

const SCHEDULES = [
    [
        'cleanup_expired_sessions',
        '*/15 * * * *',
    ],
    [
        'cleanup_expired_auth_codes',
        '*/15 * * * *',
    ],
    [
        'cleanup_expired_password_resets',
        '*/30 * * * *',
    ],
    [
        'process_notifications',
        '* * * * *',
    ],
    [
        'process_communications',
        '* * * * *',
    ],
    [
        'process_outbox_events',
        '* * * * *',
    ],
    [
        'cleanup_temporary_files',
        '0 * * * *',
    ],
    [
        'reconcile_payments',
        '*/15 * * * *',
    ],
    [
        'release_expired_property_reservations',
        '*/10 * * * *',
    ],
    [
        'release_expired_material_reservations',
        '*/15 * * * *',
    ],
    [
        'process_appointment_reminders',
        '*/5 * * * *',
    ],
    [
        'process_scheduled_reports',
        '*/15 * * * *',
    ],
    [
        'aggregate_property_metrics',
        '0 1 * * *',
    ],
    [
        'cleanup_expired_idempotency_keys',
        '0 * * * *',
    ],
    [
        'process_invoice_reminders',
        '0 8 * * *',
    ],
];

export async function up(connection) {
    for (const [key, expression] of SCHEDULES) {
        await ensureSeedRow(
            connection,
            'job_schedules',
            { schedule_key: key },
            {
                job_type: key,
                schedule_expression: expression,
                timezone: 'Africa/Nairobi',
                is_active: 0,
            },
        );
    }
}
