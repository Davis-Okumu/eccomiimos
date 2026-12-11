import {
    DELIVERY_LIMITS,
    WEBHOOK_INBOX_STATUS,
} from '../delivery/delivery.constants.js';

export { WEBHOOK_INBOX_STATUS };

export const WEBHOOK_EVENT_TYPE = Object.freeze({
    ACCEPTED: 'accepted',
    DELIVERED: 'delivered',
    DEFERRED: 'deferred',
    FAILED: 'failed',
    HARD_BOUNCE: 'hard_bounce',
    SOFT_BOUNCE: 'soft_bounce',
    COMPLAINT: 'complaint',
    UNKNOWN: 'unknown',
});

export const WEBHOOK_FAILURE_CODE = Object.freeze({
    AUTHENTICATION_FAILED: 'AUTHENTICATION_FAILED',
    INVALID_EVENT: 'INVALID_EVENT',
    EVENT_CONFLICT: 'EVENT_CONFLICT',
    DISPATCH_NOT_FOUND: 'DISPATCH_NOT_FOUND',
    DISPATCH_CONFLICT: 'DISPATCH_CONFLICT',
    LEASE_EXPIRED: 'LEASE_EXPIRED',
    ATTEMPTS_EXHAUSTED: 'ATTEMPTS_EXHAUSTED',
    RECONCILIATION_REQUIRED: 'RECONCILIATION_REQUIRED',
    SUPPRESSION_REVIEW_REQUIRED: 'SUPPRESSION_REVIEW_REQUIRED',
});

export const WEBHOOK_LIMITS = Object.freeze({
    maximumPayloadBytes: DELIVERY_LIMITS.maximumWebhookPayloadBytes,
    maximumSanitizedBytes: DELIVERY_LIMITS.maximumSanitizedEventBytes,
    maximumIdentifierLength: 255,
    maximumAccountKeyLength: 100,
    maximumHeaderLength: 8192,
    maximumHeaders: 64,
    maximumClockSkewSeconds: 300,
    defaultLeaseSeconds: 120,
    maximumProcessingAttempts: 10,
    defaultRetrySeconds: 60,
    maximumRetrySeconds: 3600,
});

export const WEBHOOK_ACTIVATION = Object.freeze({
    authenticationAdaptersEnabled: false,
    ingestionEnabled: false,
    processingEnabled: false,
    reconciliationEnabled: false,
    suppressionMutationEnabled: false,
    httpEnabled: false,
});
