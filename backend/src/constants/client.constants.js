export const CLIENT_TYPE = Object.freeze({
    INDIVIDUAL: 'individual',
    COMPANY: 'company',
    ORGANIZATION: 'organization',
    GOVERNMENT: 'government',
});

export const CLIENT_STATUS = Object.freeze({
    PROSPECT: 'prospect',
    ACTIVE: 'active',
    INACTIVE: 'inactive',
    SUSPENDED: 'suspended',
    ARCHIVED: 'archived',
});

export const CLIENT_INTEREST = Object.freeze({
    PROPERTY_PURCHASE: 'property_purchase',
    CONSTRUCTION: 'construction',
    CONSULTANCY: 'consultancy',
    MULTIPLE: 'multiple',
    OTHER: 'other',
});

export const CLIENT_CONTACT_PREFERENCE = Object.freeze({
    EMAIL: 'email',
    PHONE: 'phone',
    SMS: 'sms',
    WHATSAPP: 'whatsapp',
});

export const CLIENT_VERIFICATION_STATUS = Object.freeze({
    UNVERIFIED: 'unverified',
    PENDING: 'pending',
    VERIFIED: 'verified',
    REJECTED: 'rejected',
});
