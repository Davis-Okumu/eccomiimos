export const DOCUMENT_TYPE = Object.freeze({
    IDENTIFICATION: 'identification',
    TITLE_DEED: 'title_deed',
    PROPERTY_AGREEMENT: 'property_agreement',
    CONTRACT: 'contract',
    QUOTATION: 'quotation',
    INVOICE: 'invoice',
    RECEIPT: 'receipt',
    DRAWING: 'drawing',
    FLOOR_PLAN: 'floor_plan',
    BUILDING_APPROVAL: 'building_approval',
    PERMIT: 'permit',
    SITE_REPORT: 'site_report',
    INSPECTION_REPORT: 'inspection_report',
    COMPLETION_CERTIFICATE: 'completion_certificate',
    PAYMENT_PROOF: 'payment_proof',
    OTHER: 'other',
});

export const DOCUMENT_STATUS = Object.freeze({
    DRAFT: 'draft',
    ACTIVE: 'active',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    REJECTED: 'rejected',
    SUPERSEDED: 'superseded',
    ARCHIVED: 'archived',
});

export const DOCUMENT_ACCESS_LEVEL = Object.freeze({
    INTERNAL: 'internal',
    CLIENT_SHARED: 'client_shared',
    RESTRICTED: 'restricted',
    PUBLIC: 'public',
});

export const DOCUMENT_ENTITY_TYPE = Object.freeze({
    PROPERTY: 'property',
    PROPERTY_SALE: 'property_sale',
    CLIENT: 'client',
    CONSTRUCTION_REQUEST: 'construction_request',
    PROJECT: 'project',
    QUOTATION: 'quotation',
    CONTRACT: 'contract',
    INVOICE: 'invoice',
    PAYMENT: 'payment',
    EXPENSE: 'expense',
    CONTRACTOR: 'contractor',
    SUPPLIER: 'supplier',
    PURCHASE_ORDER: 'purchase_order',
});
