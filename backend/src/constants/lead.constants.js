export const LEAD_STATUS = Object.freeze({
    NEW: 'new',
    CONTACTED: 'contacted',
    QUALIFIED: 'qualified',
    CONSULTATION: 'consultation',
    PROPOSAL_SENT: 'proposal_sent',
    NEGOTIATION: 'negotiation',
    WON: 'won',
    LOST: 'lost',
    ARCHIVED: 'archived',
});

export const LEAD_SOURCE = Object.freeze({
    WEBSITE: 'website',
    PROPERTY_ENQUIRY: 'property_enquiry',
    CONSTRUCTION_REQUEST: 'construction_request',
    REFERRAL: 'referral',
    SOCIAL_MEDIA: 'social_media',
    PHONE: 'phone',
    EMAIL: 'email',
    WHATSAPP: 'whatsapp',
    WALK_IN: 'walk_in',
    MANUAL: 'manual',
    OTHER: 'other',
});

export const LEAD_PRIORITY = Object.freeze({
    LOW: 'low',
    NORMAL: 'normal',
    HIGH: 'high',
    URGENT: 'urgent',
});

export const LEAD_TEMPERATURE = Object.freeze({
    COLD: 'cold',
    WARM: 'warm',
    HOT: 'hot',
});

export const FOLLOW_UP_STATUS = Object.freeze({
    PENDING: 'pending',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
});

export const LEAD_ACTIVITY_TYPE = Object.freeze({
    NOTE: 'note',
    CALL: 'call',
    EMAIL: 'email',
    MEETING: 'meeting',
    MESSAGE: 'message',
    FOLLOW_UP: 'follow_up',
    STATUS_CHANGE: 'status_change',
    ASSIGNMENT: 'assignment',
});
