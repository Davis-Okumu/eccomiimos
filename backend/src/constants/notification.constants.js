export const NOTIFICATION_CHANNEL = Object.freeze({
    IN_APP: 'in_app',
    EMAIL: 'email',
    SMS: 'sms',
});

export const NOTIFICATION_STATUS = Object.freeze({
    PENDING: 'pending',
    PROCESSING: 'processing',
    SENT: 'sent',
    DELIVERED: 'delivered',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
});

export const NOTIFICATION_PRIORITY = Object.freeze({
    LOW: 'low',
    NORMAL: 'normal',
    HIGH: 'high',
    URGENT: 'urgent',
});

export const NOTIFICATION_TYPE = Object.freeze({
    ACCOUNT: 'account',
    SECURITY: 'security',
    PROPERTY: 'property',
    PROPERTY_SALE: 'property_sale',
    ENQUIRY: 'enquiry',
    APPOINTMENT: 'appointment',
    CONSTRUCTION: 'construction',
    PROJECT: 'project',
    MILESTONE: 'milestone',
    TASK: 'task',
    QUOTATION: 'quotation',
    CONTRACT: 'contract',
    INVOICE: 'invoice',
    PAYMENT: 'payment',
    DOCUMENT: 'document',
    SYSTEM: 'system',
    ANNOUNCEMENT: 'announcement',
});

export const NOTIFICATION_RECIPIENT_TYPE = Object.freeze({
    ADMIN: 'admin',
    CLIENT: 'client',
    EXTERNAL: 'external',
});
