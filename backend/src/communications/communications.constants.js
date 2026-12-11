import {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_DIRECTION,
    COMMUNICATION_STATUS,
    COMMUNICATION_TEMPLATE_TYPE,
    COMMUNICATION_CONSENT_STATUS,
    COMMUNICATION_PROVIDER,
} from '../constants/communication.constants.js';

export {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_DIRECTION,
    COMMUNICATION_TEMPLATE_TYPE,
    COMMUNICATION_CONSENT_STATUS,
    COMMUNICATION_PROVIDER,
};

export const COMMUNICATION_MESSAGE_STATUS = Object.freeze({
    ...COMMUNICATION_STATUS,
    PENDING: 'pending',
});

export const SUPPORTED_COMMUNICATION_CHANNELS = Object.freeze([
    COMMUNICATION_CHANNEL.EMAIL,
    COMMUNICATION_CHANNEL.SMS,
    COMMUNICATION_CHANNEL.IN_APP,
]);

export const COMMUNICATION_ATTEMPT_STATUS = Object.freeze({
    PENDING: 'pending',
    PROCESSING: 'processing',
    ACCEPTED: 'accepted',
    DELIVERED: 'delivered',
    FAILED: 'failed',
    UNKNOWN: 'unknown',
});

export const COMMUNICATION_PROVIDER_RESULT = Object.freeze({
    ACCEPTED: 'accepted',
    DELIVERED: 'delivered',
    REJECTED: 'rejected',
    UNKNOWN: 'unknown',
});

export const COMMUNICATION_FAILURE_CODE = Object.freeze({
    INVALID_MESSAGE: 'INVALID_MESSAGE',
    INVALID_RECIPIENT: 'INVALID_RECIPIENT',
    TEMPLATE_UNAVAILABLE: 'TEMPLATE_UNAVAILABLE',
    TEMPLATE_INVALID: 'TEMPLATE_INVALID',
    CONSENT_REQUIRED: 'CONSENT_REQUIRED',
    RECIPIENT_SUPPRESSED: 'RECIPIENT_SUPPRESSED',
    MESSAGE_EXPIRED: 'MESSAGE_EXPIRED',
    PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
    PROVIDER_REJECTED: 'PROVIDER_REJECTED',
    PROVIDER_RATE_LIMITED: 'PROVIDER_RATE_LIMITED',
    PROVIDER_TIMEOUT: 'PROVIDER_TIMEOUT',
    PROVIDER_OUTCOME_UNKNOWN: 'PROVIDER_OUTCOME_UNKNOWN',
    ATTEMPTS_EXHAUSTED: 'ATTEMPTS_EXHAUSTED',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
});

export const COMMUNICATION_TABLES = Object.freeze({
    TEMPLATES: 'communication_templates',
    MESSAGES: 'communication_messages',
    ATTEMPTS: 'communication_delivery_attempts',
    PROVIDER_EVENTS: 'communication_provider_events',
    NEWSLETTER_SUBSCRIBERS: 'newsletter_subscribers',
});

export const COMMUNICATION_DEFAULTS = Object.freeze({
    enabled: false,
    emailEnabled: false,
    smsEnabled: false,
    inAppEnabled: false,
    marketingEnabled: false,
    webhooksEnabled: false,
    defaultLocale: 'en',
    fallbackLocale: 'en',
    priority: 100,
    maxAttempts: 5,
    concurrency: 2,
    requestTimeoutMs: 10000,
    initialRetryDelayMs: 30000,
    maximumRetryDelayMs: 3600000,
});

export const COMMUNICATION_LIMITS = Object.freeze({
    providerNameLength: 50,
    providerMessageIdLength: 255,
    templateCodeLength: 100,
    localeLength: 20,
    recipientLength: 254,
    subjectLength: 500,
    bodyBytes: 65536,
    smsCharacters: 1600,
    variableNameLength: 64,
    variableValueLength: 8192,
    variableCount: 100,
    placeholderCount: 500,
    priority: 65535,
    maxAttempts: 20,
    concurrency: 10,
    minimumTimeoutMs: 1000,
    maximumTimeoutMs: 60000,
    minimumRetryDelayMs: 1000,
    maximumRetryDelayMs: 86400000,
});

export const COMMUNICATION_ACTIVATION_POLICY = Object.freeze({
    deliveryReady: false,
    marketingReady: false,
    webhookReady: false,
    automaticRetryReady: false,
    administrativeReplayReady: false,
});

export const COMMUNICATION_SECURITY_POLICY = Object.freeze({
    authenticationDeliveryIsolated: true,
    marketingRequiresConsent: true,
    suppressionsRequired: true,
    rawProviderResponsesPersisted: false,
    rawCredentialsLogged: false,
    plaintextSensitivePayloadsAllowed: false,
    arbitraryHtmlRenderingAllowed: false,
    automaticProviderFailoverAllowed: false,
    unknownOutcomeAutomaticRetryAllowed: false,
});
