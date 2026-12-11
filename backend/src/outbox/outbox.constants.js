/**
 * Transactional outbox infrastructure constants.
 *
 * No event delivery is activated by importing this module.
 */

export const OUTBOX_TABLE = 'outbox_events';

export const OUTBOX_STATUS = Object.freeze({
    PENDING: 'pending',
    PROCESSING: 'processing',
    PROCESSED: 'processed',
    FAILED: 'failed',
});

export const OUTBOX_FAILURE_CODE = Object.freeze({
    INVALID_PAYLOAD: 'INVALID_PAYLOAD',
    INVALID_EVENT: 'INVALID_EVENT',
    HANDLER_NOT_REGISTERED: 'HANDLER_NOT_REGISTERED',
    HANDLER_FAILED: 'HANDLER_FAILED',
    LEASE_EXPIRED: 'LEASE_EXPIRED',
    ATTEMPTS_EXHAUSTED: 'ATTEMPTS_EXHAUSTED',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
});

export const OUTBOX_DEFAULTS = Object.freeze({
    enabled: false,
    maxAttempts: 5,
    claimBatchSize: 10,
    concurrency: 2,
    pollingIntervalMs: 5000,
    leaseDurationMs: 120000,
    heartbeatIntervalMs: 30000,
    initialRetryDelayMs: 30000,
    maximumRetryDelayMs: 3600000,
    shutdownTimeoutMs: 30000,
});

export const OUTBOX_LIMITS = Object.freeze({
    maximumEventTypeLength: 100,
    maximumAggregateTypeLength: 100,
    maximumAggregateIdLength: 100,
    maximumPayloadBytes: 16384,
    maximumAttempts: 20,
    maximumClaimBatchSize: 25,
    maximumConcurrency: 10,
    maximumInspectionLimit: 100,
});

export const OUTBOX_ACTIVATION_POLICY = Object.freeze({
    publicationReady: false,
    deliveryReady: false,
    administrativeReplayReady: false,
    automaticDisposalEnabled: false,
});

export const OUTBOX_DELIVERY_POLICY = Object.freeze({
    deliveryGuarantee: 'at_least_once',
    requireTransaction: true,
    requireStableEventIdentity: true,
    requireRegisteredHandler: true,
    requirePayloadValidation: true,
    requireLeaseToken: true,
    requireLeaseExpirationCheck: true,
    requireBoundedRetries: true,
    requireIdempotentHandler: true,
    allowTerminalEventRestart: false,
    allowArbitraryFailureMessages: false,
    allowAutomaticDisposal: false,
});

export const OUTBOX_STATUS_TRANSITIONS = Object.freeze({
    [OUTBOX_STATUS.PENDING]: Object.freeze([
        OUTBOX_STATUS.PROCESSING,
        OUTBOX_STATUS.FAILED,
    ]),

    [OUTBOX_STATUS.PROCESSING]: Object.freeze([
        OUTBOX_STATUS.PENDING,
        OUTBOX_STATUS.PROCESSED,
        OUTBOX_STATUS.FAILED,
    ]),

    [OUTBOX_STATUS.PROCESSED]: Object.freeze([]),
    [OUTBOX_STATUS.FAILED]: Object.freeze([]),
});
