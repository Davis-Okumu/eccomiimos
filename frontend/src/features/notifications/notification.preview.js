import {
    notificationTypes,
} from './notification-api.contract.js';

const samples = [
    {
        type: 'document',
        title: 'Document workspace update',
        body: 'Example notification for a document shared with an account.',
        target: '/account/documents',
        unread: true,
    },
    {
        type: 'payment',
        title: 'Payment record update',
        body: 'Example of a verified payment notification. No payment has been made.',
        target: '/account/payments',
        unread: true,
    },
    {
        type: 'project',
        title: 'Construction project update',
        body: 'Example milestone progress notification.',
        target: '/account/projects',
        unread: true,
    },
    {
        type: 'property_sale',
        title: 'Property reservation update',
        body: 'Example property transaction status notification.',
        target: null,
        unread: false,
    },
    {
        type: 'appointment',
        title: 'Appointment reminder',
        body: 'Example reminder for an upcoming property viewing.',
        target: '/account/appointments',
        unread: false,
    },
    {
        type: 'security',
        title: 'Account security reminder',
        body: 'Keep your account secure. This is not a real account security event.',
        target: null,
        unread: false,
    },
];

export function createNotificationPreview() {
    const now = Date.now();

    return samples.map((item, index) => ({
        publicId:
            `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,

        notificationType: item.type,
        title: item.title,
        body: item.body,
        targetPath: item.target,
        createdAt: new Date(now - (index + 1) * 3600000).toISOString(),
        readAt: item.unread ? null : new Date(now).toISOString(),
        expiresAt: null,
    }));
}

export function createPreferencePreview() {
    return notificationTypes.map(notificationType => ({
        notificationType,
        channel: 'in_app',
        enabled: true,
        mandatory: notificationType === 'security',
    }));
}

export function notificationLabel(value) {
    return String(value)
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}