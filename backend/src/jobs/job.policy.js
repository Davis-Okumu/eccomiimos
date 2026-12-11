import {
    JOB_STATUS,
    JOB_ATTEMPT_STATUS,
    JOB_TYPE,
    JOB_FAILURE_CODE,
    JOB_DEFAULTS,
    JOB_LIMITS,
    JOB_TERMINAL_STATUSES,
    JOB_STATUS_TRANSITIONS,
    JOB_ATTEMPT_TRANSITIONS,
} from './job.constants.js';

/**
 * Shared background job policy.
 *
 * Validation is independent of Express and MySQL.
 * State transitions must additionally be enforced
 * by conditional database mutations.
 */

export const JOB_EXECUTION_POLICY = Object.freeze({
    requireRegisteredHandler: true,
    requireUniqueJobKey: true,
    requireTransactionalClaim: true,
    requireLeaseToken: true,
    requireLeaseOwnership: true,
    requireAttemptRecord: true,
    requireBoundedRetries: true,
    requireExpiredLeaseRecovery: true,
    requireDeadLetterRecord: true,
    requireGracefulShutdown: true,

    allowConcurrentDuplicateClaim: false,
    allowTerminalJobRestart: false,
    allowArbitraryFailureMessages: false,
    allowAutomaticRetentionDisposal: false,

    executionGuarantee: 'at_least_once',
});

const KEY_PATTERN =
    /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;

const TYPE_PATTERN =
    /^[a-z][a-z0-9_]*$/;

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FAILURE_CODE_PATTERN =
    /^[A-Z][A-Z0-9_]*$/;

const SENSITIVE_PAYLOAD_KEY_PATTERN =
    /password|passwd|secret|token|authorization|cookie|credential|privatekey|apikey|otp|recoverycode|sessionid/i;

const UNSAFE_OBJECT_KEYS = new Set([
    '__proto__',
    'prototype',
    'constructor',
]);

const ENQUEUE_FIELDS = Object.freeze([
    'jobKey',
    'jobType',
    'payload',
    'priority',
    'maxAttempts',
    'availableAt',
]);

const EXECUTION_OPTIONS_FIELDS = Object.freeze([
    'enabled',
    'pollingIntervalMs',
    'leaseDurationMs',
    'heartbeatIntervalMs',
    'initialRetryDelayMs',
    'maximumRetryDelayMs',
    'claimBatchSize',
    'concurrency',
    'shutdownTimeoutMs',
    'schedulerIntervalMs',
]);

function readRestrictedRecord(
    input,
    allowedFields,
    label,
) {
    if (
        input === null ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            `${label} must be an object.`,
        );
    }

    const prototype = Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            `${label} must be a plain object.`,
        );
    }

    const result = Object.create(null);

    for (const key of Reflect.ownKeys(input)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw new TypeError(
                `${label} contains an unsupported field.`,
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(
                input,
                key,
            );

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                `${label} contains an invalid property.`,
            );
        }

        result[key] = descriptor.value;
    }

    return Object.freeze(result);
}

function assertIntegerRange(
    value,
    minimum,
    maximum,
    label,
) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new RangeError(
            `${label} is outside its permitted range.`,
        );
    }

    return value;
}

function assertString(
    value,
    maximumLength,
    pattern,
    label,
) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > maximumLength ||
        !pattern.test(value)
    ) {
        throw new TypeError(
            `Invalid ${label}.`,
        );
    }

    return value;
}

export function assertJobKey(value) {
    return assertString(
        value,
        JOB_LIMITS.maximumJobKeyLength,
        KEY_PATTERN,
        'job key',
    );
}

export function assertScheduleKey(value) {
    return assertString(
        value,
        JOB_LIMITS.maximumScheduleKeyLength,
        KEY_PATTERN,
        'schedule key',
    );
}

export function assertJobType(value) {
    const jobType = assertString(
        value,
        JOB_LIMITS.maximumJobTypeLength,
        TYPE_PATTERN,
        'job type',
    );

    if (!Object.values(JOB_TYPE).includes(jobType)) {
        throw new TypeError(
            'Unsupported background job type.',
        );
    }

    return jobType;
}

export function assertWorkerId(value) {
    return assertString(
        value,
        JOB_LIMITS.maximumWorkerIdLength,
        KEY_PATTERN,
        'worker identifier',
    );
}

export function assertLeaseToken(value) {
    return assertString(
        value,
        36,
        UUID_PATTERN,
        'lease token',
    ).toLowerCase();
}

export function assertJobPublicId(value) {
    return assertString(
        value,
        36,
        UUID_PATTERN,
        'job public identifier',
    ).toLowerCase();
}

export function normalizeJobDatabaseId(value) {
    let normalized;

    if (typeof value === 'bigint') {
        normalized = value.toString();
    }
    else if (
        typeof value === 'number' &&
        Number.isSafeInteger(value)
    ) {
        normalized = String(value);
    }
    else if (typeof value === 'string') {
        normalized = value;
    }
    else {
        throw new TypeError(
            'Invalid job database identifier.',
        );
    }

    if (
        !/^[1-9][0-9]{0,19}$/.test(normalized) ||
        BigInt(normalized) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid job database identifier.',
        );
    }

    return normalized;
}

export function assertJobStatus(value) {
    if (!Object.values(JOB_STATUS).includes(value)) {
        throw new TypeError(
            'Invalid background job status.',
        );
    }

    return value;
}

export function assertJobAttemptStatus(value) {
    if (
        !Object.values(
            JOB_ATTEMPT_STATUS,
        ).includes(value)
    ) {
        throw new TypeError(
            'Invalid job attempt status.',
        );
    }

    return value;
}

export function assertJobFailureCode(value) {
    const failureCode = assertString(
        value,
        JOB_LIMITS.maximumFailureCodeLength,
        FAILURE_CODE_PATTERN,
        'job failure code',
    );

    if (
        !Object.values(
            JOB_FAILURE_CODE,
        ).includes(failureCode)
    ) {
        throw new TypeError(
            'Unsupported job failure code.',
        );
    }

    return failureCode;
}

export function normalizeJobPriority(
    value = JOB_DEFAULTS.priority,
) {
    return assertIntegerRange(
        value,
        0,
        JOB_LIMITS.maximumPriority,
        'Job priority',
    );
}

export function normalizeJobMaxAttempts(
    value = JOB_DEFAULTS.maxAttempts,
) {
    return assertIntegerRange(
        value,
        1,
        JOB_LIMITS.maximumAttempts,
        'Maximum job attempts',
    );
}

export function normalizeJobAttemptCount(value) {
    return assertIntegerRange(
        value,
        0,
        4294967295,
        'Job attempt count',
    );
}

export function normalizeJobClaimBatchSize(
    value = JOB_DEFAULTS.claimBatchSize,
) {
    return assertIntegerRange(
        value,
        1,
        JOB_LIMITS.maximumClaimBatchSize,
        'Job claim batch size',
    );
}

export function normalizeJobConcurrency(
    value = JOB_DEFAULTS.concurrency,
) {
    return assertIntegerRange(
        value,
        1,
        JOB_LIMITS.maximumConcurrency,
        'Job concurrency',
    );
}

export function normalizeJobDate(
    value = new Date(),
) {
    if (!(value instanceof Date)) {
        throw new TypeError(
            'Job date must be a Date instance.',
        );
    }

    const timestamp = Date.prototype.getTime.call(
        value,
    );

    if (!Number.isFinite(timestamp)) {
        throw new TypeError(
            'Invalid job date.',
        );
    }

    const result = new Date(timestamp);
    const year = result.getUTCFullYear();

    if (year < 1000 || year > 9999) {
        throw new RangeError(
            'Job date exceeds database date range.',
        );
    }

    return result;
}

export function isTerminalJobStatus(status) {
    return JOB_TERMINAL_STATUSES.includes(
        assertJobStatus(status),
    );
}

export function canTransitionJobStatus(
    currentStatus,
    nextStatus,
) {
    const current = assertJobStatus(currentStatus);
    const next = assertJobStatus(nextStatus);

    return JOB_STATUS_TRANSITIONS[
        current
    ].includes(next);
}

export function assertJobStatusTransition(
    currentStatus,
    nextStatus,
) {
    if (
        !canTransitionJobStatus(
            currentStatus,
            nextStatus,
        )
    ) {
        throw new Error(
            'Invalid background job state transition.',
        );
    }

    return nextStatus;
}

export function assertJobAttemptTransition(
    currentStatus,
    nextStatus,
) {
    const current =
        assertJobAttemptStatus(currentStatus);

    const next =
        assertJobAttemptStatus(nextStatus);

    if (
        !JOB_ATTEMPT_TRANSITIONS[
            current
        ].includes(next)
    ) {
        throw new Error(
            'Invalid job attempt state transition.',
        );
    }

    return next;
}

export function hasRemainingJobAttempts(
    attemptCount,
    maxAttempts,
) {
    return (
        normalizeJobAttemptCount(attemptCount) <
        normalizeJobMaxAttempts(maxAttempts)
    );
}

export function calculateJobRetryDelayMs({
    attemptCount,
    initialDelayMs =
        JOB_DEFAULTS.initialRetryDelayMs,
    maximumDelayMs =
        JOB_DEFAULTS.maximumRetryDelayMs,
}) {
    const attempts =
        normalizeJobAttemptCount(attemptCount);

    const initial = assertIntegerRange(
        initialDelayMs,
        JOB_LIMITS.minimumRetryDelayMs,
        JOB_LIMITS.maximumRetryDelayMs,
        'Initial retry delay',
    );

    const maximum = assertIntegerRange(
        maximumDelayMs,
        initial,
        JOB_LIMITS.maximumRetryDelayMs,
        'Maximum retry delay',
    );

    const exponent = Math.min(
        Math.max(attempts - 1, 0),
        30,
    );

    return Math.min(
        initial * (2 ** exponent),
        maximum,
    );
}

export function calculateJobRetryDate({
    attemptCount,
    now = new Date(),
    initialDelayMs,
    maximumDelayMs,
}) {
    const date = normalizeJobDate(now);

    const delay = calculateJobRetryDelayMs({
        attemptCount,
        initialDelayMs,
        maximumDelayMs,
    });

    return normalizeJobDate(
        new Date(date.getTime() + delay),
    );
}

export function normalizeJobExecutionOptions(
    input = {},
) {
    const options = readRestrictedRecord(
        input,
        EXECUTION_OPTIONS_FIELDS,
        'Job execution options',
    );

    const enabled =
        options.enabled === undefined
            ? JOB_DEFAULTS.enabled
            : options.enabled;

    if (typeof enabled !== 'boolean') {
        throw new TypeError(
            'Job enabled flag must be boolean.',
        );
    }

    const pollingIntervalMs = assertIntegerRange(
        options.pollingIntervalMs ??
            JOB_DEFAULTS.pollingIntervalMs,
        JOB_LIMITS.minimumPollingIntervalMs,
        JOB_LIMITS.maximumPollingIntervalMs,
        'Job polling interval',
    );

    const leaseDurationMs = assertIntegerRange(
        options.leaseDurationMs ??
            JOB_DEFAULTS.leaseDurationMs,
        JOB_LIMITS.minimumLeaseDurationMs,
        JOB_LIMITS.maximumLeaseDurationMs,
        'Job lease duration',
    );

    const heartbeatIntervalMs = assertIntegerRange(
        options.heartbeatIntervalMs ??
            JOB_DEFAULTS.heartbeatIntervalMs,
        JOB_LIMITS.minimumHeartbeatIntervalMs,
        JOB_LIMITS.maximumHeartbeatIntervalMs,
        'Job heartbeat interval',
    );

    if (heartbeatIntervalMs * 2 >= leaseDurationMs) {
        throw new RangeError(
            'Heartbeat must be shorter than half the lease duration.',
        );
    }

    const initialRetryDelayMs = assertIntegerRange(
        options.initialRetryDelayMs ??
            JOB_DEFAULTS.initialRetryDelayMs,
        JOB_LIMITS.minimumRetryDelayMs,
        JOB_LIMITS.maximumRetryDelayMs,
        'Initial retry delay',
    );

    const maximumRetryDelayMs = assertIntegerRange(
        options.maximumRetryDelayMs ??
            JOB_DEFAULTS.maximumRetryDelayMs,
        initialRetryDelayMs,
        JOB_LIMITS.maximumRetryDelayMs,
        'Maximum retry delay',
    );

    const claimBatchSize =
        normalizeJobClaimBatchSize(
            options.claimBatchSize,
        );

    const concurrency =
        normalizeJobConcurrency(
            options.concurrency,
        );

    const shutdownTimeoutMs = assertIntegerRange(
        options.shutdownTimeoutMs ??
            JOB_DEFAULTS.shutdownTimeoutMs,
        JOB_LIMITS.minimumShutdownTimeoutMs,
        JOB_LIMITS.maximumShutdownTimeoutMs,
        'Job shutdown timeout',
    );

    const schedulerIntervalMs = assertIntegerRange(
        options.schedulerIntervalMs ??
            JOB_DEFAULTS.schedulerIntervalMs,
        JOB_LIMITS.minimumSchedulerIntervalMs,
        JOB_LIMITS.maximumSchedulerIntervalMs,
        'Job scheduler interval',
    );

    return Object.freeze({
        enabled,
        pollingIntervalMs,
        leaseDurationMs,
        heartbeatIntervalMs,
        initialRetryDelayMs,
        maximumRetryDelayMs,
        claimBatchSize,
        concurrency,
        shutdownTimeoutMs,
        schedulerIntervalMs,
    });
}

/**
 * Clone JSON-compatible data without invoking
 * getters or accepting custom object prototypes.
 *
 * The payload is not a general-purpose secret store.
 * Handlers must separately validate their own schemas.
 */
export function normalizeJobPayload(input = null) {
    const ancestors = new Set();

    let nodes = 0;

    function clone(value, depth) {
        nodes += 1;

        if (
            nodes > JOB_LIMITS.maximumPayloadNodes ||
            depth > JOB_LIMITS.maximumPayloadDepth
        ) {
            throw new RangeError(
                'Job payload exceeds structural limits.',
            );
        }

        if (
            value === null ||
            typeof value === 'boolean'
        ) {
            return value;
        }

        if (typeof value === 'string') {
            if (
                Buffer.byteLength(value, 'utf8') >
                JOB_LIMITS.maximumPayloadBytes
            ) {
                throw new RangeError(
                    'Job payload string is too large.',
                );
            }

            return value;
        }

        if (typeof value === 'number') {
            if (!Number.isFinite(value)) {
                throw new TypeError(
                    'Job payload contains an invalid number.',
                );
            }

            return value;
        }

        if (
            typeof value !== 'object' ||
            ancestors.has(value)
        ) {
            throw new TypeError(
                'Job payload must contain acyclic JSON data.',
            );
        }

        ancestors.add(value);

        try {
            if (Array.isArray(value)) {
                if (
                    Object.getPrototypeOf(value) !==
                    Array.prototype
                ) {
                    throw new TypeError(
                        'Unsupported job payload array.',
                    );
                }

                const length =
                    Object.getOwnPropertyDescriptor(
                        value,
                        'length',
                    ).value;

                if (
                    length >
                    JOB_LIMITS.maximumPayloadNodes
                ) {
                    throw new RangeError(
                        'Job payload array is too large.',
                    );
                }

                const keys = Reflect.ownKeys(value);

                if (keys.length !== length + 1) {
                    throw new TypeError(
                        'Sparse or extended payload arrays are unsupported.',
                    );
                }

                const result = [];

                for (let index = 0; index < length; index += 1) {
                    const descriptor =
                        Object.getOwnPropertyDescriptor(
                            value,
                            String(index),
                        );

                    if (
                        !descriptor ||
                        !Object.hasOwn(
                            descriptor,
                            'value',
                        )
                    ) {
                        throw new TypeError(
                            'Invalid payload array entry.',
                        );
                    }

                    result.push(
                        clone(
                            descriptor.value,
                            depth + 1,
                        ),
                    );
                }

                return Object.freeze(result);
            }

            const prototype =
                Object.getPrototypeOf(value);

            if (
                prototype !== Object.prototype &&
                prototype !== null
            ) {
                throw new TypeError(
                    'Job payload must contain plain objects.',
                );
            }

            const result = Object.create(null);

            for (const key of Reflect.ownKeys(value)) {
                if (
                    typeof key !== 'string' ||
                    key.length > 100 ||
                    UNSAFE_OBJECT_KEYS.has(key) ||
                    SENSITIVE_PAYLOAD_KEY_PATTERN.test(
                        key.replace(/[^a-z0-9]/gi, ''),
                    )
                ) {
                    throw new TypeError(
                        'Job payload contains a prohibited field.',
                    );
                }

                const descriptor =
                    Object.getOwnPropertyDescriptor(
                        value,
                        key,
                    );

                if (
                    !descriptor ||
                    !descriptor.enumerable ||
                    !Object.hasOwn(
                        descriptor,
                        'value',
                    )
                ) {
                    throw new TypeError(
                        'Invalid job payload property.',
                    );
                }

                result[key] = clone(
                    descriptor.value,
                    depth + 1,
                );
            }

            return Object.freeze(result);
        }
        finally {
            ancestors.delete(value);
        }
    }

    const payload = clone(input, 0);

    const serialized = JSON.stringify(payload);

    if (
        Buffer.byteLength(serialized, 'utf8') >
        JOB_LIMITS.maximumPayloadBytes
    ) {
        throw new RangeError(
            'Job payload exceeds maximum byte size.',
        );
    }

    return payload;
}

export function serializeJobPayload(input = null) {
    const payload = normalizeJobPayload(input);

    return payload === null
        ? null
        : JSON.stringify(payload);
}

export function normalizeJobEnqueueInput(input) {
    const safeInput = readRestrictedRecord(
        input,
        ENQUEUE_FIELDS,
        'Job enqueue input',
    );

    return Object.freeze({
        jobKey: assertJobKey(safeInput.jobKey),

        jobType: assertJobType(safeInput.jobType),

        payload: normalizeJobPayload(
            safeInput.payload,
        ),

        priority: normalizeJobPriority(
            safeInput.priority,
        ),

        maxAttempts: normalizeJobMaxAttempts(
            safeInput.maxAttempts,
        ),

        availableAt: normalizeJobDate(
            safeInput.availableAt,
        ),
    });
}
