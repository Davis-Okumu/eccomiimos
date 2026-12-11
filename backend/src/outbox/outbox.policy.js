import {
    normalizeJobPayload,
    normalizeJobDatabaseId,
    normalizeJobExecutionOptions,
    normalizeJobDate,
} from '../jobs/job.policy.js';

import {
    OUTBOX_STATUS,
    OUTBOX_FAILURE_CODE,
    OUTBOX_DEFAULTS,
    OUTBOX_LIMITS,
    OUTBOX_STATUS_TRANSITIONS,
    OUTBOX_ACTIVATION_POLICY,
} from './outbox.constants.js';

const statuses = new Set(Object.values(OUTBOX_STATUS));

const failureCodes = new Set(
    Object.values(OUTBOX_FAILURE_CODE),
);

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertPlainRecord(value, name) {
    if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        (
            Object.getPrototypeOf(value) !== Object.prototype &&
            Object.getPrototypeOf(value) !== null
        )
    ) {
        throw new TypeError(`${name} must be a plain object.`);
    }

    for (const key of Reflect.ownKeys(value)) {
        const descriptor =
            Object.getOwnPropertyDescriptor(value, key);

        if (
            typeof key !== 'string' ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(`${name} contains invalid properties.`);
        }
    }

    return value;
}

function assertAllowedFields(value, fields, name) {
    assertPlainRecord(value, name);

    const allowed = new Set(fields);

    for (const key of Reflect.ownKeys(value)) {
        if (!allowed.has(key)) {
            throw new TypeError(`Unsupported ${name} field.`);
        }
    }

    return value;
}

function assertIdentifier(value, maximum, pattern, name) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > maximum ||
        !pattern.test(value)
    ) {
        throw new TypeError(`Invalid ${name}.`);
    }

    return value;
}

function assertInteger(value, minimum, maximum, name) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new TypeError(`Invalid ${name}.`);
    }

    return value;
}

export function assertOutboxPublicId(value) {
    if (
        typeof value !== 'string' ||
        !uuidPattern.test(value) ||
        value.toLowerCase() ===
            '00000000-0000-0000-0000-000000000000'
    ) {
        throw new TypeError('Invalid outbox public identifier.');
    }

    return value.toLowerCase();
}

export function assertOutboxLeaseToken(value) {
    return assertOutboxPublicId(value);
}

export function normalizeOutboxDatabaseId(value) {
    return normalizeJobDatabaseId(value);
}

/**
 * Versioned event names:
 * property.published.v1
 * enquiry.received.v1
 *
 * A syntactically valid name is not automatically registered.
 */
export function assertOutboxEventType(value) {
    return assertIdentifier(
        value,
        OUTBOX_LIMITS.maximumEventTypeLength,
        /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+\.v[1-9][0-9]*$/,
        'event type',
    );
}

export function assertOutboxAggregateType(value) {
    return assertIdentifier(
        value,
        OUTBOX_LIMITS.maximumAggregateTypeLength,
        /^[a-z][a-z0-9_]*$/,
        'aggregate type',
    );
}

export function assertOutboxAggregateId(value) {
    return assertIdentifier(
        value,
        OUTBOX_LIMITS.maximumAggregateIdLength,
        /^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/,
        'aggregate identifier',
    );
}

export function assertOutboxStatus(value) {
    if (!statuses.has(value)) {
        throw new TypeError('Invalid outbox status.');
    }

    return value;
}

export function assertOutboxFailureCode(value) {
    if (!failureCodes.has(value)) {
        throw new TypeError('Invalid outbox failure code.');
    }

    return value;
}

export function normalizeOutboxAttemptCount(value) {
    return assertInteger(
        value,
        0,
        4294967295,
        'outbox attempt count',
    );
}

export function normalizeOutboxClaimBatchSize(
    value = OUTBOX_DEFAULTS.claimBatchSize,
) {
    return assertInteger(
        value,
        1,
        OUTBOX_LIMITS.maximumClaimBatchSize,
        'outbox claim batch size',
    );
}

export function normalizeOutboxInspectionLimit(value = 25) {
    return assertInteger(
        value,
        1,
        OUTBOX_LIMITS.maximumInspectionLimit,
        'outbox inspection limit',
    );
}

export function normalizeOutboxPayload(value) {
    assertPlainRecord(value, 'event payload');

    const normalized = normalizeJobPayload(value);

    if (
        Buffer.byteLength(
            JSON.stringify(normalized),
            'utf8',
        ) > OUTBOX_LIMITS.maximumPayloadBytes
    ) {
        throw new TypeError('Event payload exceeds its size limit.');
    }

    return normalized;
}

function canonicalize(value) {
    if (Array.isArray(value)) {
        return value.map(canonicalize);
    }

    if (value !== null && typeof value === 'object') {
        const result = Object.create(null);

        for (const key of Object.keys(value).sort()) {
            result[key] = canonicalize(value[key]);
        }

        return result;
    }

    return value;
}

export function serializeOutboxPayload(value) {
    return JSON.stringify(
        canonicalize(normalizeOutboxPayload(value)),
    );
}

export function decodeOutboxPayload(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Expected serialized event payload.');
    }

    return normalizeOutboxPayload(JSON.parse(value));
}

export function normalizeOutboxPublication(input) {
    assertAllowedFields(
        input,
        [
            'publicId',
            'eventType',
            'aggregateType',
            'aggregateId',
            'payload',
            'availableAt',
        ],
        'event publication',
    );

    return Object.freeze({
        publicId: assertOutboxPublicId(input.publicId),

        eventType: assertOutboxEventType(input.eventType),

        aggregateType:
            assertOutboxAggregateType(input.aggregateType),

        aggregateId:
            assertOutboxAggregateId(input.aggregateId),

        payload: normalizeOutboxPayload(input.payload),

        availableAt: normalizeJobDate(
            input.availableAt ?? new Date(),
        ),
    });
}

export function normalizeOutboxOwnership(input) {
    assertAllowedFields(
        input,
        ['eventId', 'leaseToken'],
        'outbox ownership',
    );

    return Object.freeze({
        eventId: normalizeOutboxDatabaseId(input.eventId),
        leaseToken: assertOutboxLeaseToken(input.leaseToken),
    });
}

export function normalizeOutboxExecutionOptions(input = {}) {
    assertAllowedFields(
        input,
        Object.keys(OUTBOX_DEFAULTS),
        'outbox execution options',
    );

    const {
        maxAttempts = OUTBOX_DEFAULTS.maxAttempts,
        ...executionInput
    } = input;

    const {
        maxAttempts: ignored,
        ...defaults
    } = OUTBOX_DEFAULTS;

    const execution = normalizeJobExecutionOptions({
        ...defaults,
        ...executionInput,
    });

    if (
        execution.enabled &&
        !OUTBOX_ACTIVATION_POLICY.deliveryReady
    ) {
        throw new Error('Outbox delivery is not authorized.');
    }

    return Object.freeze({
        enabled: execution.enabled,
        maxAttempts: assertInteger(
            maxAttempts,
            1,
            OUTBOX_LIMITS.maximumAttempts,
            'outbox maximum attempts',
        ),
        claimBatchSize: execution.claimBatchSize,
        concurrency: execution.concurrency,
        pollingIntervalMs: execution.pollingIntervalMs,
        leaseDurationMs: execution.leaseDurationMs,
        heartbeatIntervalMs: execution.heartbeatIntervalMs,
        initialRetryDelayMs: execution.initialRetryDelayMs,
        maximumRetryDelayMs: execution.maximumRetryDelayMs,
        shutdownTimeoutMs: execution.shutdownTimeoutMs,
    });
}

export function canTransitionOutboxStatus(current, next) {
    assertOutboxStatus(current);
    assertOutboxStatus(next);

    return OUTBOX_STATUS_TRANSITIONS[current].includes(next);
}

export function assertOutboxStatusTransition(current, next) {
    if (!canTransitionOutboxStatus(current, next)) {
        throw new Error('Invalid outbox status transition.');
    }

    return next;
}

export function calculateOutboxRetryDelayMs(
    attemptCount,
    options = {},
) {
    const attempts = normalizeOutboxAttemptCount(attemptCount);

    const execution = normalizeOutboxExecutionOptions(options);

    return Math.min(
        execution.maximumRetryDelayMs,
        execution.initialRetryDelayMs *
            2 ** Math.min(Math.max(attempts - 1, 0), 30),
    );
}

export function toOutboxSqlDate(value) {
    return normalizeJobDate(value)
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
}
