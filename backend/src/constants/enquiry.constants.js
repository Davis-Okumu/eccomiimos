export const ENQUIRY_TYPE = Object.freeze({
    GENERAL: 'general',
    PROPERTY: 'property',
    CONSTRUCTION: 'construction',
    PROJECT: 'project',
    CONSULTATION: 'consultation',
    SUPPORT: 'support',
});

export const ENQUIRY_STATUS = Object.freeze({
    NEW: 'new',
    OPEN: 'open',
    IN_PROGRESS: 'in_progress',
    AWAITING_CLIENT: 'awaiting_client',
    RESOLVED: 'resolved',
    CLOSED: 'closed',
    SPAM: 'spam',
});

export const ENQUIRY_PRIORITY = Object.freeze({
    LOW: 'low',
    NORMAL: 'normal',
    HIGH: 'high',
    URGENT: 'urgent',
});

export const ENQUIRY_SOURCE = Object.freeze({
    WEBSITE: 'website',
    CLIENT_PORTAL: 'client_portal',
    EMAIL: 'email',
    PHONE: 'phone',
    WHATSAPP: 'whatsapp',
    MANUAL: 'manual',
});
