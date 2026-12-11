export const APPLICATION_NAME = 'Eccomiimos';

export const APPLICATION_ENVIRONMENTS = Object.freeze({
    DEVELOPMENT: 'development',
    TEST: 'test',
    PRODUCTION: 'production',
});

export const API_VERSIONS = Object.freeze({
    V1: 'v1',
});

export const APPLICATION_INTERFACES = Object.freeze({
    ADMIN: 'admin',
    PUBLIC: 'public',
    CLIENT: 'client',
    WEBHOOKS: 'webhooks',
});

export const RECORD_STATUS = Object.freeze({
    ACTIVE: 'active',
    INACTIVE: 'inactive',
    ARCHIVED: 'archived',
});

export const SORT_DIRECTION = Object.freeze({
    ASC: 'asc',
    DESC: 'desc',
});

export const DATABASE_TIMEZONE = 'Z';

export const DATABASE_CHARSET = 'utf8mb4';

export const BUSINESS_DEFAULTS = Object.freeze({
    COUNTRY: 'KE',
    CURRENCY: 'KES',
    LOCALE: 'en-KE',
    TIMEZONE: 'Africa/Nairobi',
});

export const SUPPORTED_CURRENCIES = Object.freeze([
    'KES',
    'USD',
    'EUR',
    'GBP',
]);

export const ENTITY_VISIBILITY = Object.freeze({
    PUBLIC: 'public',
    PRIVATE: 'private',
    INTERNAL: 'internal',
});
