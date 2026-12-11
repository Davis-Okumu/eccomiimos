import {
    createHash,
    randomUUID,
} from 'node:crypto';

import {
    DELIVERY_CHANNEL,
    DELIVERY_STATUS,
    DELIVERY_TERMINAL_STATUSES,
    DELIVERY_FAILURE_CODE,
    DELIVERY_LIMITS,
    DELIVERY_TRANSITIONS,
} from './delivery.constants.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const IDENTIFIER_PATTERN =
    /^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/;

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

const UINT64_MAX = 18446744073709551615n;

function assertRecord(value, allowedKeys) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError(
            'Delivery policy requires a plain record.',
        );
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid delivery record prototype.',
        );
    }

    for (const key of Reflect.ownKeys(value)) {
        const descriptor =
            Object.getOwnPropertyDescriptor(value, key);

        if (
            typeof key !== 'string' ||
            !allowedKeys.includes(key) ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                'Unsupported delivery record property.',
            );
        }
    }

    return value;
}

function assertInteger(value, minimum, maximum, label) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new TypeError(`Invalid ${label}.`);
    }

    return value;
}

function assertIdentifier(value, maximum, label) {
    if (
        typeof value !== 'string' ||
        value.length > maximum ||
        !IDENTIFIER_PATTERN.test(value)
    ) {
        throw new TypeError(`Invalid ${label}.`);
    }

    return value;
}

function assertPublicId(value) {
    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid delivery public identifier.',
        );
    }

    return value;
}

function normalizeLeaseVersion(value) {
    if (
        typeof value !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(value) ||
        BigInt(value) > UINT64_MAX
    ) {
        throw new TypeError(
            'Invalid delivery lease version.',
        );
    }

    return value;
}

function assertDate(value, label) {
    if (
        !(value instanceof Date) ||
        !Number.isFinite(value.getTime())
    ) {
        throw new TypeError(`Invalid ${label}.`);
    }

    return new Date(value.getTime());
}

export function assertDeliveryChannel(channel) {
    if (!Object.values(DELIVERY_CHANNEL).includes(channel)) {
        throw new TypeError(
            'Unsupported external delivery channel.',
        );
    }

    return channel;
}

export function assertDeliveryStatus(status) {
    if (!Object.values(DELIVERY_STATUS).includes(status)) {
        throw new TypeError(
            'Unsupported delivery status.',
        );
    }

    return status;
}

export function assertDeliveryFailureCode(code) {
    if (!Object.values(DELIVERY_FAILURE_CODE).includes(code)) {
        throw new TypeError(
            'Unsupported delivery failure code.',
        );
    }

    return code;
}

export function isTerminalDeliveryStatus(status) {
    return DELIVERY_TERMINAL_STATUSES.includes(
        assertDeliveryStatus(status),
    );
}

export function assertDeliveryTransition(from, to) {
    assertDeliveryStatus(from);
    assertDeliveryStatus(to);

    if (!DELIVERY_TRANSITIONS[from].includes(to)) {
        throw new Error(
            'Prohibited delivery state transition.',
        );
    }

    return true;
}

export function normalizeDeliveryClaimOptions(input) {
    assertRecord(input, [
        'workerId',
        'batchSize',
        'leaseSeconds',
    ]);

    return Object.freeze({
        workerId: assertIdentifier(
            input.workerId,
            DELIVERY_LIMITS.maximumWorkerIdentifierLength,
            'worker identifier',
        ),

        batchSize: assertInteger(
            input.batchSize ??
                DELIVERY_LIMITS.defaultClaimBatchSize,
            1,
            DELIVERY_LIMITS.maximumClaimBatchSize,
            'claim batch size',
        ),

        leaseSeconds: assertInteger(
            input.leaseSeconds ??
                DELIVERY_LIMITS.defaultLeaseSeconds,
            DELIVERY_LIMITS.minimumLeaseSeconds,
            DELIVERY_LIMITS.maximumLeaseSeconds,
            'lease duration',
        ),
    });
}

export function createDeliveryLeaseToken() {
    return randomUUID();
}

export function normalizeDeliveryLeaseIdentity(input) {
    assertRecord(input, [
        'jobPublicId',
        'workerId',
        'leaseToken',
        'leaseVersion',
    ]);

    return Object.freeze({
        jobPublicId: assertPublicId(
            input.jobPublicId,
        ),

        workerId: assertIdentifier(
            input.workerId,
            DELIVERY_LIMITS.maximumWorkerIdentifierLength,
            'worker identifier',
        ),

        leaseToken: assertPublicId(
            input.leaseToken,
        ),

        leaseVersion: normalizeLeaseVersion(
            input.leaseVersion,
        ),
    });
}

export function normalizeDeliveryAttemptLimits(input) {
    assertRecord(input, [
        'attemptCount',
        'maxAttempts',
    ]);

    const maxAttempts = assertInteger(
        input.maxAttempts ??
            DELIVERY_LIMITS.defaultMaxAttempts,
        1,
        DELIVERY_LIMITS.maximumAttempts,
        'maximum attempts',
    );

    const attemptCount = assertInteger(
        input.attemptCount,
        0,
        maxAttempts,
        'attempt count',
    );

    return Object.freeze({
        attemptCount,
        maxAttempts,
        attemptsRemaining: maxAttempts - attemptCount,
        exhausted: attemptCount === maxAttempts,
    });
}

export function calculateDeliveryRetryDelay(input) {
    assertRecord(input, [
        'attemptNumber',
        'jitterRatio',
    ]);

    const attemptNumber = assertInteger(
        input.attemptNumber,
        1,
        DELIVERY_LIMITS.maximumAttempts,
        'attempt number',
    );

    const jitterRatio = input.jitterRatio ?? 0.5;

    if (
        typeof jitterRatio !== 'number' ||
        !Number.isFinite(jitterRatio) ||
        jitterRatio < 0 ||
        jitterRatio > 1
    ) {
        throw new TypeError(
            'Invalid retry jitter ratio.',
        );
    }

    const exponentialDelay = Math.min(
        DELIVERY_LIMITS.maximumRetryDelayMs,
        DELIVERY_LIMITS.initialRetryDelayMs *
            (2 ** (attemptNumber - 1)),
    );

    return Math.floor(
        exponentialDelay * (0.5 + jitterRatio * 0.5),
    );
}

export function resolveDeliveryRetry(input) {
    assertRecord(input, [
        'providerOutcome',
        'retrySafe',
        'attemptCount',
        'maxAttempts',
        'now',
        'expiresAt',
        'jitterRatio',
    ]);

    if (
        ![
            'accepted',
            'delivered',
            'rejected',
            'unknown',
        ].includes(input.providerOutcome)
    ) {
        throw new TypeError(
            'Invalid provider outcome.',
        );
    }

    if (typeof input.retrySafe !== 'boolean') {
        throw new TypeError(
            'Retry safety must be explicitly classified.',
        );
    }

    const attempts = normalizeDeliveryAttemptLimits({
        attemptCount: input.attemptCount,
        maxAttempts: input.maxAttempts,
    });

    if (attempts.attemptCount === 0) {
        throw new TypeError(
            'A provider outcome requires an existing attempt.',
        );
    }

    const now = assertDate(input.now, 'current time');

    const expiresAt = assertDate(
        input.expiresAt,
        'message expiry',
    );

    if (
        input.providerOutcome === 'accepted' ||
        input.providerOutcome === 'delivered'
    ) {
        return Object.freeze({
            retryAllowed: false,
            reconciliationRequired: false,
            reason: 'PROVIDER_CONFIRMED',
            nextAttemptAt: null,
        });
    }

    if (input.providerOutcome === 'unknown') {
        return Object.freeze({
            retryAllowed: false,
            reconciliationRequired: true,
            reason: 'PROVIDER_OUTCOME_UNKNOWN',
            nextAttemptAt: null,
        });
    }

    if (input.retrySafe !== true) {
        return Object.freeze({
            retryAllowed: false,
            reconciliationRequired: false,
            reason: 'RETRY_NOT_SAFE',
            nextAttemptAt: null,
        });
    }

    if (attempts.exhausted) {
        return Object.freeze({
            retryAllowed: false,
            reconciliationRequired: false,
            reason: 'ATTEMPTS_EXHAUSTED',
            nextAttemptAt: null,
        });
    }

    const delay = calculateDeliveryRetryDelay({
        attemptNumber: attempts.attemptCount,
        jitterRatio: input.jitterRatio,
    });

    const nextAttemptAt = new Date(
        now.getTime() + delay,
    );

    if (
        nextAttemptAt.getTime() >= expiresAt.getTime()
    ) {
        return Object.freeze({
            retryAllowed: false,
            reconciliationRequired: false,
            reason: 'MESSAGE_EXPIRED',
            nextAttemptAt: null,
        });
    }

    return Object.freeze({
        retryAllowed: true,
        reconciliationRequired: false,
        reason: 'RETRY_SCHEDULED',
        nextAttemptAt: nextAttemptAt.toISOString(),
    });
}

export function classifyExpiredDeliveryLease(status) {
    assertDeliveryStatus(status);

    if (status === DELIVERY_STATUS.LEASED) {
        return Object.freeze({
            recoveryCandidate: true,
            requiresDispatchInspection: true,
            automaticRetryAllowed: false,
            reconciliationRequired: false,
        });
    }

    if (status === DELIVERY_STATUS.DISPATCHING) {
        return Object.freeze({
            recoveryCandidate: true,
            requiresDispatchInspection: true,
            automaticRetryAllowed: false,
            reconciliationRequired: true,
        });
    }

    return Object.freeze({
        recoveryCandidate: false,
        requiresDispatchInspection: false,
        automaticRetryAllowed: false,
        reconciliationRequired: false,
    });
}

export function createDispatchIdempotencyKey(input) {
    assertRecord(input, [
        'jobPublicId',
        'attemptNumber',
        'provider',
        'providerAccountKey',
    ]);

    const jobPublicId = assertPublicId(
        input.jobPublicId,
    );

    const attemptNumber = assertInteger(
        input.attemptNumber,
        1,
        DELIVERY_LIMITS.maximumAttempts,
        'attempt number',
    );

    const provider = assertIdentifier(
        input.provider,
        DELIVERY_LIMITS.maximumProviderIdentifierLength,
        'provider',
    );

    const providerAccountKey = assertIdentifier(
        input.providerAccountKey,
        DELIVERY_LIMITS.maximumProviderIdentifierLength,
        'provider account key',
    );

    return createHash('sha256')
        .update(
            JSON.stringify([
                'eccomiimos:communication-dispatch:v1',
                jobPublicId,
                attemptNumber,
                provider,
                providerAccountKey,
            ]),
            'utf8',
        )
        .digest('hex');
}

export function assertDispatchFingerprint(value) {
    if (
        typeof value !== 'string' ||
        !SHA256_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid dispatch fingerprint.',
        );
    }

    return value;
}

/**
 * Structural policy only.
 *
 * A valid transition, lease identity or idempotency key
 * does not establish authorization to send a message.
 */
export function assertDeliveryActivationAllowed() {
    throw new Error(
        'Communication delivery activation is disabled.',
    );
}

export function getDeliveryPolicyCapabilities() {
    return Object.freeze({
        stateTransitionPolicy: true,
        boundedClaimOptions: true,
        leaseIdentityValidation: true,
        leaseVersionValidation: true,
        attemptLimitValidation: true,
        retrySchedulingPolicy: true,
        uncertainOutcomeProtection: true,
        dispatchIdempotencyKeyDerivation: true,
        expiredLeaseClassification: true,

        queuePersistenceImplemented: false,
        workerClaimImplemented: false,
        providerDispatchImplemented: false,
        webhookProcessingImplemented: false,
        reconciliationImplemented: false,
        runtimeVerified: false,
        deliveryActivationReady: false,
    });
}
