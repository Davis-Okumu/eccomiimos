export const DELIVERY_CHANNEL = Object.freeze({
    EMAIL: 'email',
    SMS: 'sms',
});

export const DELIVERY_STATUS = Object.freeze({
    PENDING: 'pending',
    LEASED: 'leased',
    DISPATCHING: 'dispatching',
    RETRY_WAIT: 'retry_wait',
    ACCEPTED: 'accepted',
    DELIVERED: 'delivered',
    UNCERTAIN: 'uncertain',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    EXPIRED: 'expired',
});

export const DISPATCH_STATUS = Object.freeze({
    PREPARED: 'prepared',
    DISPATCHING: 'dispatching',
    ACCEPTED: 'accepted',
    DELIVERED: 'delivered',
    REJECTED: 'rejected',
    UNCERTAIN: 'uncertain',
    ABANDONED: 'abandoned',
    FAILED: 'failed',
});

export const WEBHOOK_INBOX_STATUS = Object.freeze({
    PENDING: 'pending',
    PROCESSING: 'processing',
    RETRY_WAIT: 'retry_wait',
    PROCESSED: 'processed',
    IGNORED: 'ignored',
    QUARANTINED: 'quarantined',
    FAILED: 'failed',
});

export const DELIVERY_TERMINAL_STATUSES = Object.freeze([
    DELIVERY_STATUS.DELIVERED,
    DELIVERY_STATUS.FAILED,
    DELIVERY_STATUS.CANCELLED,
    DELIVERY_STATUS.EXPIRED,
]);

export const DELIVERY_FAILURE_CODE = Object.freeze({
    ELIGIBILITY_DENIED: 'ELIGIBILITY_DENIED',
    SUPPRESSION_ACTIVE: 'SUPPRESSION_ACTIVE',
    CONSENT_UNAVAILABLE: 'CONSENT_UNAVAILABLE',
    RECIPIENT_UNVERIFIED: 'RECIPIENT_UNVERIFIED',
    MESSAGE_EXPIRED: 'MESSAGE_EXPIRED',
    ATTEMPTS_EXHAUSTED: 'ATTEMPTS_EXHAUSTED',
    PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
    PROVIDER_REJECTED: 'PROVIDER_REJECTED',
    PROVIDER_TIMEOUT: 'PROVIDER_TIMEOUT',
    PROVIDER_OUTCOME_UNKNOWN: 'PROVIDER_OUTCOME_UNKNOWN',
    PROVIDER_RATE_LIMITED: 'PROVIDER_RATE_LIMITED',
    LEASE_EXPIRED: 'LEASE_EXPIRED',
    LEASE_CONFLICT: 'LEASE_CONFLICT',
    INVALID_PROVIDER_RESPONSE: 'INVALID_PROVIDER_RESPONSE',
    RECONCILIATION_REQUIRED: 'RECONCILIATION_REQUIRED',
});

export const DELIVERY_LIMITS = Object.freeze({
    defaultMaxAttempts: 5,
    maximumAttempts: 20,

    defaultLeaseSeconds: 120,
    minimumLeaseSeconds: 30,
    maximumLeaseSeconds: 900,

    defaultClaimBatchSize: 20,
    maximumClaimBatchSize: 100,

    defaultConcurrency: 2,
    maximumConcurrency: 20,

    defaultProviderTimeoutMs: 10000,
    maximumProviderTimeoutMs: 60000,

    initialRetryDelayMs: 30000,
    maximumRetryDelayMs: 3600000,

    maximumWebhookPayloadBytes: 262144,
    maximumSanitizedEventBytes: 16384,

    maximumWorkerIdentifierLength: 100,
    maximumProviderIdentifierLength: 100,
    maximumProviderMessageIdLength: 255,
});

export const DELIVERY_ACTIVATION_DEFAULTS = Object.freeze({
    queueEnabled: false,
    workerEnabled: false,
    emailEnabled: false,
    smsEnabled: false,
    webhookEnabled: false,
    reconciliationEnabled: false,
    providerRequestsEnabled: false,
});

export const DELIVERY_TRANSITIONS = Object.freeze({
    pending: Object.freeze([
        'leased',
        'cancelled',
        'expired',
        'failed',
    ]),

    leased: Object.freeze([
        'pending',
        'dispatching',
        'retry_wait',
        'cancelled',
        'expired',
        'failed',
    ]),

    dispatching: Object.freeze([
        'accepted',
        'delivered',
        'retry_wait',
        'uncertain',
        'failed',
    ]),

    retry_wait: Object.freeze([
        'leased',
        'cancelled',
        'expired',
        'failed',
    ]),

    accepted: Object.freeze([
        'delivered',
        'failed',
        'uncertain',
    ]),

    uncertain: Object.freeze([
        'accepted',
        'delivered',
        'failed',
    ]),

    delivered: Object.freeze([]),
    failed: Object.freeze([]),
    cancelled: Object.freeze([]),
    expired: Object.freeze([]),
});
