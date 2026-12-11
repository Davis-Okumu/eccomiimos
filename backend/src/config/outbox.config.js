import {
    OUTBOX_DEFAULTS,
    OUTBOX_ACTIVATION_POLICY,
} from '../outbox/outbox.constants.js';

import {
    normalizeOutboxExecutionOptions,
} from '../outbox/outbox.policy.js';

/**
 * Outbox configuration foundation.
 *
 * Environment and lifecycle integration are deliberately
 * separated from activation authorization.
 */

function assertRecord(value, allowed, name) {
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
            !allowed.includes(key) ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(`Unsupported ${name} property.`);
        }
    }

    return value;
}

function assertBoolean(value, name) {
    if (typeof value !== 'boolean') {
        throw new TypeError(`${name} must be boolean.`);
    }

    return value;
}

function assertShutdownTimeout(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1000 ||
        value > 60000
    ) {
        throw new TypeError(
            'Invalid application shutdown timeout.',
        );
    }

    return value;
}

export const OUTBOX_EXECUTION_STRATEGY = Object.freeze({
    dedicatedWorker: true,
    scheduledJobDelivery: false,
    independentSubscribers: false,
    automaticDisposal: false,
});

export function createOutboxConfig({
    execution = {},
    publicationEnabled = false,
    applicationShutdownTimeoutMs = 10000,
} = {}) {
    assertRecord(
        execution,
        Object.keys(OUTBOX_DEFAULTS),
        'outbox execution configuration',
    );

    const publication = assertBoolean(
        publicationEnabled,
        'Outbox publication flag',
    );

    const applicationTimeout = assertShutdownTimeout(
        applicationShutdownTimeoutMs,
    );

    const normalized = normalizeOutboxExecutionOptions({
        ...OUTBOX_DEFAULTS,
        ...execution,
    });

    if (
        publication &&
        !OUTBOX_ACTIVATION_POLICY.publicationReady
    ) {
        throw new Error(
            'Outbox publication is not authorized.',
        );
    }

    if (
        normalized.enabled &&
        !OUTBOX_ACTIVATION_POLICY.deliveryReady
    ) {
        throw new Error(
            'Outbox delivery is not authorized.',
        );
    }

    if (
        normalized.enabled &&
        normalized.shutdownTimeoutMs >= applicationTimeout
    ) {
        throw new Error(
            'Outbox shutdown timeout must be shorter than ' +
            'the application shutdown timeout.',
        );
    }

    return Object.freeze({
        publicationEnabled: publication,

        execution: normalized,

        applicationShutdownTimeoutMs: applicationTimeout,

        strategy: OUTBOX_EXECUTION_STRATEGY,

        administrativeReplayEnabled: false,

        automaticDisposalEnabled: false,
    });
}

export const outboxConfig = createOutboxConfig();