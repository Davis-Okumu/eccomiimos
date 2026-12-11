export const PAYMENT_METHOD = Object.freeze({
    MPESA: 'mpesa',
    BANK_TRANSFER: 'bank_transfer',
    CASH: 'cash',
    CHEQUE: 'cheque',
    CARD: 'card',
    OTHER: 'other',
});

export const PAYMENT_PROVIDER = Object.freeze({
    MPESA: 'mpesa',
    MANUAL: 'manual',
});

export const PAYMENT_STATUS = Object.freeze({
    INITIATED: 'initiated',
    PENDING: 'pending',
    UNDER_REVIEW: 'under_review',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    EXPIRED: 'expired',
    PARTIALLY_REFUNDED: 'partially_refunded',
    REFUNDED: 'refunded',
});

export const PAYMENT_PURPOSE = Object.freeze({
    INVOICE: 'invoice',
    PROPERTY_DEPOSIT: 'property_deposit',
    PROPERTY_PURCHASE: 'property_purchase',
    CONSTRUCTION_DEPOSIT: 'construction_deposit',
    PROJECT_MILESTONE: 'project_milestone',
    CONSULTATION: 'consultation',
    OTHER: 'other',
});

export const REFUND_STATUS = Object.freeze({
    REQUESTED: 'requested',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    PROCESSING: 'processing',
    COMPLETED: 'completed',
    REJECTED: 'rejected',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
});

export const PAYMENT_EVENT_TYPE = Object.freeze({
    INITIATED: 'initiated',
    PROVIDER_RESPONSE: 'provider_response',
    WEBHOOK_RECEIVED: 'webhook_received',
    STATUS_CHANGED: 'status_changed',
    RECONCILED: 'reconciled',
    MANUALLY_VERIFIED: 'manually_verified',
    REFUND_REQUESTED: 'refund_requested',
    REFUND_COMPLETED: 'refund_completed',
});

export const PAYMENT_STATUS_TRANSITIONS = Object.freeze({
    initiated: Object.freeze([
        'pending',
        'under_review',
        'completed',
        'failed',
        'cancelled',
    ]),

    pending: Object.freeze([
        'under_review',
        'completed',
        'failed',
        'cancelled',
        'expired',
    ]),

    under_review: Object.freeze([
        'pending',
        'completed',
        'failed',
        'cancelled',
    ]),

    completed: Object.freeze([
        'partially_refunded',
        'refunded',
    ]),

    partially_refunded: Object.freeze(['refunded']),

    failed: Object.freeze([]),
    cancelled: Object.freeze([]),
    expired: Object.freeze([]),
    refunded: Object.freeze([]),
});
