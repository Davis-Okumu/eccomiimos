export const NEWSLETTER_STATUS = Object.freeze({
    PENDING: 'pending',
    CONFIRMED: 'confirmed',
    UNSUBSCRIBED: 'unsubscribed',
    SUPPRESSED: 'suppressed',
});

export const NEWSLETTER_TOKEN_PURPOSE = Object.freeze({
    CONFIRMATION: 'confirmation',
    UNSUBSCRIBE: 'unsubscribe',
});

export const NEWSLETTER_CONSENT_SOURCE = Object.freeze({
    PUBLIC_FORM: 'public_form',
    CLIENT_ACCOUNT: 'client_account',
    SUBSCRIPTION_CONFIRMATION: 'subscription_confirmation',
    UNSUBSCRIBE: 'unsubscribe',
});

export const NEWSLETTER_LIMITS = Object.freeze({
    maximumEmailLength: 254,
    maximumNameLength: 200,
    confirmationTokenBytes: 32,
    confirmationLifetimeSeconds: 86400,
    unsubscribeLifetimeSeconds: 31536000,
    minimumResendIntervalSeconds: 300,
    defaultPageSize: 25,
    maximumPageSize: 100,
});

export const NEWSLETTER_ACTIVATION = Object.freeze({
    publicSubscriptionEnabled: false,
    confirmationDeliveryEnabled: false,
    confirmationEnabled: false,
    unsubscribeEnabled: false,
    adminManagementEnabled: false,
    campaignEnrollmentEnabled: false,
});
