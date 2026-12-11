export const INVOICE_STATUS = Object.freeze({
    DRAFT: 'draft',
    ISSUED: 'issued',
    SENT: 'sent',
    PARTIALLY_PAID: 'partially_paid',
    PAID: 'paid',
    OVERDUE: 'overdue',
    VOID: 'void',
    CANCELLED: 'cancelled',
});

export const INVOICE_TYPE = Object.freeze({
    DEPOSIT: 'deposit',
    PROPERTY_SALE: 'property_sale',
    CONSTRUCTION: 'construction',
    MILESTONE: 'milestone',
    PROGRESS: 'progress',
    FINAL: 'final',
    CONSULTANCY: 'consultancy',
    OTHER: 'other',
});

export const INVOICE_ITEM_TYPE = Object.freeze({
    MATERIAL: 'material',
    LABOUR: 'labour',
    SERVICE: 'service',
    EQUIPMENT: 'equipment',
    PROPERTY: 'property',
    OTHER: 'other',
});

export const CREDIT_NOTE_STATUS = Object.freeze({
    DRAFT: 'draft',
    ISSUED: 'issued',
    APPLIED: 'applied',
    VOID: 'void',
});

export const PAYMENT_TERMS = Object.freeze({
    IMMEDIATE: 'immediate',
    NET_7: 'net_7',
    NET_14: 'net_14',
    NET_30: 'net_30',
    NET_60: 'net_60',
    CUSTOM: 'custom',
});
