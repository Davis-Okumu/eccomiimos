export const QUOTATION_STATUS = Object.freeze({
    DRAFT: 'draft',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    SENT: 'sent',
    VIEWED: 'viewed',
    ACCEPTED: 'accepted',
    REJECTED: 'rejected',
    REVISION_REQUESTED: 'revision_requested',
    SUPERSEDED: 'superseded',
    EXPIRED: 'expired',
    CANCELLED: 'cancelled',
    CONVERTED: 'converted',
});

export const QUOTATION_TYPE = Object.freeze({
    CONSTRUCTION: 'construction',
    CONSULTANCY: 'consultancy',
    PROPERTY_SERVICE: 'property_service',
    RENOVATION: 'renovation',
    OTHER: 'other',
});

export const QUOTATION_ITEM_TYPE = Object.freeze({
    MATERIAL: 'material',
    LABOUR: 'labour',
    SERVICE: 'service',
    EQUIPMENT: 'equipment',
    TRANSPORT: 'transport',
    OTHER: 'other',
});

export const DISCOUNT_TYPE = Object.freeze({
    FIXED: 'fixed',
    PERCENTAGE: 'percentage',
});

export const QUOTATION_STATUS_TRANSITIONS = Object.freeze({
    draft: Object.freeze([
        'under_review',
        'cancelled',
    ]),

    under_review: Object.freeze([
        'draft',
        'approved',
        'cancelled',
    ]),

    approved: Object.freeze([
        'sent',
        'draft',
        'cancelled',
    ]),

    sent: Object.freeze([
        'viewed',
        'accepted',
        'rejected',
        'revision_requested',
        'expired',
        'cancelled',
    ]),

    viewed: Object.freeze([
        'accepted',
        'rejected',
        'revision_requested',
        'expired',
        'cancelled',
    ]),

    revision_requested: Object.freeze([
        'superseded',
        'cancelled',
    ]),

    accepted: Object.freeze(['converted']),
    rejected: Object.freeze([]),
    superseded: Object.freeze([]),
    expired: Object.freeze([]),
    cancelled: Object.freeze([]),
    converted: Object.freeze([]),
});
