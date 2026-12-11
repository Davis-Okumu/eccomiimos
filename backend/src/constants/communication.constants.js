export const COMMUNICATION_CHANNEL = Object.freeze({
    EMAIL: 'email',
    SMS: 'sms',
    PHONE: 'phone',
    WHATSAPP: 'whatsapp',
    IN_APP: 'in_app',
});

export const COMMUNICATION_DIRECTION = Object.freeze({
    INBOUND: 'inbound',
    OUTBOUND: 'outbound',
});

export const COMMUNICATION_STATUS = Object.freeze({
    DRAFT: 'draft',
    QUEUED: 'queued',
    PROCESSING: 'processing',
    SENT: 'sent',
    DELIVERED: 'delivered',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    RECEIVED: 'received',
});

export const COMMUNICATION_TEMPLATE_TYPE = Object.freeze({
    TRANSACTIONAL: 'transactional',
    AUTHENTICATION: 'authentication',
    MARKETING: 'marketing',
    REMINDER: 'reminder',
    SYSTEM: 'system',
});

export const COMMUNICATION_CONSENT_STATUS = Object.freeze({
    UNKNOWN: 'unknown',
    OPTED_IN: 'opted_in',
    OPTED_OUT: 'opted_out',
});

export const COMMUNICATION_PROVIDER = Object.freeze({
    RESEND: 'resend',
    AFRICAS_TALKING: 'africas-talking',
    MANUAL: 'manual',
});
