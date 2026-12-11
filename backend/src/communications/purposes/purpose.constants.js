export const TRUSTED_COMMUNICATION_PURPOSE = Object.freeze({
    TRANSACTIONAL: 'transactional',
    MARKETING: 'marketing',
    NEWSLETTER: 'newsletter',
    REMINDER: 'reminder',
    SYSTEM: 'system',
});

export const COMMUNICATION_RECIPIENT_TYPE = Object.freeze({
    ADMIN: 'admin',
    CLIENT: 'client',
    SUBSCRIBER: 'subscriber',
});

export const ISOLATED_AUTHENTICATION_TEMPLATES = Object.freeze([
    'email_verification',
    'password_reset',
]);

export const PURPOSE_REGISTRY_VERSION = 1;

export const PURPOSE_ACTIVATION = Object.freeze({
    registryReady: true,
    domainAuthorizationReady: false,
    preferenceMappingReady: false,
    consentMutationReady: false,
    newsletterReady: false,
    deliveryReady: false,
});
