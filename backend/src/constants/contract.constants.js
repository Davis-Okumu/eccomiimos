export const CONTRACT_TYPE = Object.freeze({
    PROPERTY_SALE: 'property_sale',
    CONSTRUCTION: 'construction',
    CONSULTANCY: 'consultancy',
    SUBCONTRACTOR: 'subcontractor',
    SUPPLIER: 'supplier',
    SERVICE: 'service',
    OTHER: 'other',
});

export const CONTRACT_STATUS = Object.freeze({
    DRAFT: 'draft',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    AWAITING_SIGNATURE: 'awaiting_signature',
    SIGNED: 'signed',
    ACTIVE: 'active',
    SUSPENDED: 'suspended',
    COMPLETED: 'completed',
    TERMINATED: 'terminated',
    EXPIRED: 'expired',
    CANCELLED: 'cancelled',
    ARCHIVED: 'archived',
});

export const CONTRACT_PARTY_TYPE = Object.freeze({
    COMPANY: 'company',
    CLIENT: 'client',
    CONTRACTOR: 'contractor',
    SUPPLIER: 'supplier',
    OTHER: 'other',
});

export const CONTRACT_SIGNATURE_STATUS = Object.freeze({
    PENDING: 'pending',
    SIGNED: 'signed',
    DECLINED: 'declined',
    REVOKED: 'revoked',
});

export const CONTRACT_VARIATION_STATUS = Object.freeze({
    DRAFT: 'draft',
    SUBMITTED: 'submitted',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    REJECTED: 'rejected',
    CANCELLED: 'cancelled',
});
