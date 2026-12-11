export const PROPERTY_OFFER_STATUS = Object.freeze({
    PENDING: 'pending',
    UNDER_REVIEW: 'under_review',
    COUNTERED: 'countered',
    ACCEPTED: 'accepted',
    REJECTED: 'rejected',
    WITHDRAWN: 'withdrawn',
    EXPIRED: 'expired',
});

export const PROPERTY_RESERVATION_STATUS = Object.freeze({
    PENDING: 'pending',
    ACTIVE: 'active',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
    EXPIRED: 'expired',
});

export const PROPERTY_SALE_STATUS = Object.freeze({
    DRAFT: 'draft',
    NEGOTIATION: 'negotiation',
    DUE_DILIGENCE: 'due_diligence',
    AGREEMENT_PENDING: 'agreement_pending',
    AGREEMENT_SIGNED: 'agreement_signed',
    PAYMENT_PENDING: 'payment_pending',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
});

export const PROPERTY_PURCHASE_METHOD = Object.freeze({
    CASH: 'cash',
    MORTGAGE: 'mortgage',
    INSTALLMENTS: 'installments',
    OTHER: 'other',
});

export const PROPERTY_SALE_DOCUMENT_TYPE = Object.freeze({
    OFFER_LETTER: 'offer_letter',
    RESERVATION_AGREEMENT: 'reservation_agreement',
    SALE_AGREEMENT: 'sale_agreement',
    TITLE_DOCUMENT: 'title_document',
    TRANSFER_DOCUMENT: 'transfer_document',
    PAYMENT_PROOF: 'payment_proof',
    OTHER: 'other',
});
