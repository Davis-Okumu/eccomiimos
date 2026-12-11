export const PURCHASE_REQUEST_STATUS = Object.freeze({
    DRAFT: 'draft',
    SUBMITTED: 'submitted',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    REJECTED: 'rejected',
    CONVERTED: 'converted',
    CANCELLED: 'cancelled',
});

export const PURCHASE_ORDER_STATUS = Object.freeze({
    DRAFT: 'draft',
    APPROVED: 'approved',
    SENT: 'sent',
    ACKNOWLEDGED: 'acknowledged',
    PARTIALLY_RECEIVED: 'partially_received',
    RECEIVED: 'received',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
});

export const GOODS_RECEIPT_STATUS = Object.freeze({
    PENDING: 'pending',
    INSPECTED: 'inspected',
    ACCEPTED: 'accepted',
    PARTIALLY_ACCEPTED: 'partially_accepted',
    REJECTED: 'rejected',
});

export const PROCUREMENT_PRIORITY = Object.freeze({
    LOW: 'low',
    NORMAL: 'normal',
    HIGH: 'high',
    URGENT: 'urgent',
});

export const PROCUREMENT_ITEM_UNIT = Object.freeze({
    PIECE: 'piece',
    BAG: 'bag',
    BOX: 'box',
    KILOGRAM: 'kg',
    TONNE: 'tonne',
    LITRE: 'litre',
    METRE: 'metre',
    SQUARE_METRE: 'sqm',
    CUBIC_METRE: 'cbm',
    SET: 'set',
    DAY: 'day',
    HOUR: 'hour',
    OTHER: 'other',
});
