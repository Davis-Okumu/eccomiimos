export const CONSENT_DECISION = Object.freeze({
    OPTED_IN: 'opted_in',
    OPTED_OUT: 'opted_out',
    UNKNOWN: 'unknown',
});

export const CONSENT_PURPOSE = Object.freeze({
    MARKETING: 'marketing',
    NEWSLETTER: 'newsletter',
    REMINDER: 'reminder',
});

export const CONSENT_SOURCE = Object.freeze({
    ACCOUNT_PREFERENCES: 'account_preferences',
    SUBSCRIPTION_CONFIRMATION: 'subscription_confirmation',
    UNSUBSCRIBE: 'unsubscribe',
    VERIFIED_REQUEST: 'verified_request',
    PROVIDER_COMPLAINT: 'provider_complaint',
});

export const CONSENT_POLICY_VERSION = '1.0';

export const RECIPIENT_FINGERPRINT_VERSION = 1;

export const CONSENT_ACTIVATION = Object.freeze({
    publicMutationReady: false,
    administratorMutationReady: false,
    clientMutationReady: false,
    newsletterIntegrationReady: false,
    deliveryIntegrationReady: false,
});
