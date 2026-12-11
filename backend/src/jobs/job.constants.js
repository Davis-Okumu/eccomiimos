/**
 * Shared background job constants.
 *
 * Database contract:
 * database/migrations/039_background_jobs.sql
 *
 * This module has no runtime side effects.
 */

export const JOB_STATUS = Object.freeze({
    PENDING: 'pending',
    RUNNING: 'running',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
});

export const JOB_ATTEMPT_STATUS = Object.freeze({
    PENDING: 'pending',
    RUNNING: 'running',
    COMPLETED: 'completed',
    FAILED: 'failed',
    EXPIRED: 'expired',
});

export const JOB_TYPE = Object.freeze({
    RETENTION_REVIEW: 'retention_review',
    COMMUNICATIONS_RECOVERY_INSPECTION:
        'communications_recovery_inspection',

    CAMPAIGN_RECOVERY:
        'campaign_recovery',
});

export const JOB_FAILURE_CODE = Object.freeze({
    HANDLER_NOT_REGISTERED: 'HANDLER_NOT_REGISTERED',
    INVALID_PAYLOAD: 'INVALID_PAYLOAD',
    HANDLER_FAILED: 'HANDLER_FAILED',
    LEASE_EXPIRED: 'LEASE_EXPIRED',
    LEASE_LOST: 'LEASE_LOST',
    ATTEMPTS_EXHAUSTED: 'ATTEMPTS_EXHAUSTED',
    JOB_CANCELLED: 'JOB_CANCELLED',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
});

export const JOB_PRIORITY = Object.freeze({
    HIGHEST: 0,
    HIGH: 25,
    NORMAL: 100,
    LOW: 200,
    LOWEST: 65535,
});

export const JOB_DEFAULTS = Object.freeze({
    priority: JOB_PRIORITY.NORMAL,
    maxAttempts: 5,
    pollingIntervalMs: 5000,
    leaseDurationMs: 120000,
    heartbeatIntervalMs: 30000,
    initialRetryDelayMs: 30000,
    maximumRetryDelayMs: 3600000,
    claimBatchSize: 10,
    concurrency: 2,
    shutdownTimeoutMs: 30000,
    schedulerIntervalMs: 60000,
    enabled: false,
});

export const JOB_LIMITS = Object.freeze({
    maximumJobKeyLength: 100,
    maximumJobTypeLength: 100,
    maximumWorkerIdLength: 150,
    maximumFailureCodeLength: 100,
    maximumScheduleKeyLength: 100,
    maximumScheduleExpressionLength: 100,
    maximumTimezoneLength: 64,

    maximumPriority: 65535,
    maximumAttempts: 20,
    maximumClaimBatchSize: 25,
    maximumConcurrency: 10,

    minimumPollingIntervalMs: 1000,
    maximumPollingIntervalMs: 60000,

    minimumLeaseDurationMs: 30000,
    maximumLeaseDurationMs: 900000,

    minimumHeartbeatIntervalMs: 1000,
    maximumHeartbeatIntervalMs: 300000,

    minimumRetryDelayMs: 1000,
    maximumRetryDelayMs: 3600000,

    minimumSchedulerIntervalMs: 1000,
    maximumSchedulerIntervalMs: 3600000,

    minimumShutdownTimeoutMs: 1000,
    maximumShutdownTimeoutMs: 300000,

    maximumPayloadBytes: 16384,
    maximumPayloadDepth: 8,
    maximumPayloadNodes: 512,
});

export const JOB_TABLE = Object.freeze({
    JOBS: 'background_jobs',
    ATTEMPTS: 'background_job_attempts',
    SCHEDULES: 'job_schedules',
    DEAD_LETTERS: 'dead_letter_jobs',
    OUTBOX: 'outbox_events',
});

export const JOB_TERMINAL_STATUSES = Object.freeze([
    JOB_STATUS.COMPLETED,
    JOB_STATUS.FAILED,
    JOB_STATUS.CANCELLED,
]);

export const JOB_STATUS_TRANSITIONS = Object.freeze({
    [JOB_STATUS.PENDING]: Object.freeze([
        JOB_STATUS.RUNNING,
        JOB_STATUS.CANCELLED,
    ]),

    [JOB_STATUS.RUNNING]: Object.freeze([
        JOB_STATUS.PENDING,
        JOB_STATUS.COMPLETED,
        JOB_STATUS.FAILED,
    ]),

    [JOB_STATUS.COMPLETED]: Object.freeze([]),

    [JOB_STATUS.FAILED]: Object.freeze([]),

    [JOB_STATUS.CANCELLED]: Object.freeze([]),
});

export const JOB_ATTEMPT_TRANSITIONS = Object.freeze({
    [JOB_ATTEMPT_STATUS.PENDING]: Object.freeze([
        JOB_ATTEMPT_STATUS.RUNNING,
    ]),

    [JOB_ATTEMPT_STATUS.RUNNING]: Object.freeze([
        JOB_ATTEMPT_STATUS.COMPLETED,
        JOB_ATTEMPT_STATUS.FAILED,
        JOB_ATTEMPT_STATUS.EXPIRED,
    ]),

    [JOB_ATTEMPT_STATUS.COMPLETED]: Object.freeze([]),

    [JOB_ATTEMPT_STATUS.FAILED]: Object.freeze([]),

    [JOB_ATTEMPT_STATUS.EXPIRED]: Object.freeze([]),
});
