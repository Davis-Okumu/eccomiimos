import {
    ensureSeedRow,
} from '../seed.helpers.js';

const TEMPLATES = [
    [
        'client_welcome',
        'Welcome to Eccomiimos',
        'Welcome {{first_name}}. Thank you for registering.',
    ],
    [
        'email_verification',
        'Verify your email address',
        'Your verification code is {{code}}.',
    ],
    [
        'password_reset',
        'Password reset request',
        'Use the secure link {{reset_url}} to reset your password.',
    ],
    [
        'enquiry_received',
        'Enquiry received',
        'Your enquiry {{reference}} has been received.',
    ],
    [
        'appointment_confirmed',
        'Appointment confirmed',
        'Your appointment is scheduled for {{appointment_date}}.',
    ],
    [
        'appointment_reminder',
        'Appointment reminder',
        'Reminder: your appointment is on {{appointment_date}}.',
    ],
    [
        'quotation_available',
        'Your quotation is available',
        'Quotation {{reference}} is available in your account.',
    ],
    [
        'contract_available',
        'Contract available',
        'Contract {{reference}} is available for review.',
    ],
    [
        'invoice_available',
        'New invoice',
        'Invoice {{reference}} is available in your account.',
    ],
    [
        'payment_received',
        'Payment received',
        'Your payment {{reference}} has been recorded.',
    ],
    [
        'project_updated',
        'Project progress update',
        'An update is available for project {{reference}}.',
    ],
    [
        'milestone_completed',
        'Project milestone update',
        'Milestone {{milestone_name}} has been completed.',
    ],
    [
        'document_available',
        'New document available',
        'A new document is available in your account.',
    ],
    [
        'admin_new_enquiry',
        'New customer enquiry',
        'A new enquiry {{reference}} requires attention.',
    ],
    [
        'admin_security_alert',
        'Account security notification',
        'A security event requires your attention.',
    ],
];

export async function up(connection) {
    // Newsletter templates are email-only and inactive.
    // They must never enter the notification or SMS seed loops.

    await ensureSeedRow(
        connection,
        'communication_templates',
        {
            code: 'newsletter_campaign',
            channel: 'email',
            locale: 'en-KE',
        },
        {
            subject_template: 'Eccomiimos newsletter',
            body_template:
                'Thank you for subscribing to Eccomiimos updates.\n\nUnsubscribe: {{unsubscribeUrl}}',
            is_active: 0,
        },
    );

    for (const [code, subject, body] of TEMPLATES) {
        await ensureSeedRow(
            connection,
            'communication_templates',
            {
                code,
                channel: 'email',
                locale: 'en-KE',
            },
            {
                subject_template: subject,
                body_template: body,
                is_active: 0,
            },
        );

        await ensureSeedRow(
            connection,
            'notification_templates',
            {
                code,
                channel: 'in_app',
                locale: 'en-KE',
            },
            {
                subject_template: subject,
                body_template: body,
                is_active: 0,
            },
        );
    }

    for (
        const code of [
            'appointment_reminder',
            'appointment_confirmed',
            'enquiry_received',
        ]
    ) {
        const template = TEMPLATES.find(
            item => item[0] === code,
        );

        await ensureSeedRow(
            connection,
            'communication_templates',
            {
                code,
                channel: 'sms',
                locale: 'en-KE',
            },
            {
                body_template: template[2],
                is_active: 0,
            },
        );
    }
}
