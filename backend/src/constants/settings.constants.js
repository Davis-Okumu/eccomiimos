export const SETTINGS_GROUP = Object.freeze({
    COMPANY: 'company',
    BRANDING: 'branding',
    CONTACT: 'contact',
    SOCIAL: 'social',
    BUSINESS: 'business',
    PROPERTY: 'property',
    CONSTRUCTION: 'construction',
    FINANCE: 'finance',
    SECURITY: 'security',
    NOTIFICATIONS: 'notifications',
    INTEGRATIONS: 'integrations',
    SEO: 'seo',
    WEBSITE: 'website',
    MAINTENANCE: 'maintenance',
});

export const SETTINGS_VALUE_TYPE = Object.freeze({
    STRING: 'string',
    NUMBER: 'number',
    BOOLEAN: 'boolean',
    JSON: 'json',
});

export const SETTINGS_VISIBILITY = Object.freeze({
    PUBLIC: 'public',
    INTERNAL: 'internal',
    RESTRICTED: 'restricted',
});

export const SETTINGS_KEYS = Object.freeze({
    COMPANY_NAME: 'company.name',
    COMPANY_DESCRIPTION: 'company.description',
    COMPANY_EMAIL: 'contact.email',
    COMPANY_PHONE: 'contact.phone',
    COMPANY_ADDRESS: 'contact.address',
    COMPANY_WHATSAPP: 'contact.whatsapp',

    LOGO: 'branding.logo',
    FAVICON: 'branding.favicon',
    PRIMARY_COLOR: 'branding.primary_color',
    SECONDARY_COLOR: 'branding.secondary_color',

    FACEBOOK_URL: 'social.facebook',
    INSTAGRAM_URL: 'social.instagram',
    LINKEDIN_URL: 'social.linkedin',
    YOUTUBE_URL: 'social.youtube',

    DEFAULT_CURRENCY: 'business.currency',
    DEFAULT_LOCALE: 'business.locale',
    DEFAULT_TIMEZONE: 'business.timezone',

    PROPERTY_VIEWINGS_ENABLED: 'property.viewings_enabled',

    CONSTRUCTION_REQUESTS_ENABLED:
        'construction.requests_enabled',

    DEFAULT_TAX_RATE: 'finance.default_tax_rate',

    SEO_TITLE: 'seo.title',
    SEO_DESCRIPTION: 'seo.description',

    MAINTENANCE_ENABLED: 'maintenance.enabled',
    MAINTENANCE_MESSAGE: 'maintenance.message',
});

export const PUBLIC_SETTINGS_KEYS = Object.freeze([
    SETTINGS_KEYS.COMPANY_NAME,
    SETTINGS_KEYS.COMPANY_DESCRIPTION,
    SETTINGS_KEYS.COMPANY_EMAIL,
    SETTINGS_KEYS.COMPANY_PHONE,
    SETTINGS_KEYS.COMPANY_ADDRESS,
    SETTINGS_KEYS.COMPANY_WHATSAPP,
    SETTINGS_KEYS.LOGO,
    SETTINGS_KEYS.FAVICON,
    SETTINGS_KEYS.PRIMARY_COLOR,
    SETTINGS_KEYS.SECONDARY_COLOR,
    SETTINGS_KEYS.FACEBOOK_URL,
    SETTINGS_KEYS.INSTAGRAM_URL,
    SETTINGS_KEYS.LINKEDIN_URL,
    SETTINGS_KEYS.YOUTUBE_URL,
    SETTINGS_KEYS.DEFAULT_CURRENCY,
    SETTINGS_KEYS.DEFAULT_LOCALE,
    SETTINGS_KEYS.PROPERTY_VIEWINGS_ENABLED,
    SETTINGS_KEYS.CONSTRUCTION_REQUESTS_ENABLED,
    SETTINGS_KEYS.SEO_TITLE,
    SETTINGS_KEYS.SEO_DESCRIPTION,
    SETTINGS_KEYS.MAINTENANCE_ENABLED,
    SETTINGS_KEYS.MAINTENANCE_MESSAGE,
]);
