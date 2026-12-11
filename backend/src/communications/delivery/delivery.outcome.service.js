import {
    createUnknownProviderResult,
} from '../providers/provider.contract.js';

import {
    classifyDeliveryRetry,
} from './delivery.retry.service.js';

const outcomes = new WeakSet();

function unknownOutcome() {
    const result = createUnknownProviderResult();

    const outcome = Object.freeze({
        status: 'unknown',
        providerMessageId: null,
        failureCode: result.failureCode,
        retrySafe: false,
    });

    outcomes.add(outcome);

    return outcome;
}

/**
 * Conservative structural normalization.
 *
 * Structural validation does not prove that a response
 * originated from a trusted external provider.
 */
export function normalizeDeliveryProviderOutcome(value) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        return unknownOutcome();
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        return unknownOutcome();
    }

    const allowedKeys = [
        'status',
        'providerMessageId',
        'failureCode',
        'retryable',
    ];

    for (const key of Reflect.ownKeys(value)) {
        const descriptor =
            Object.getOwnPropertyDescriptor(value, key);

        if (
            typeof key !== 'string' ||
            !allowedKeys.includes(key) ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            return unknownOutcome();
        }
    }

    const status = value.status;

    if (
        !['accepted', 'delivered', 'rejected'].includes(status)
    ) {
        return unknownOutcome();
    }

    if (typeof value.retryable !== 'boolean') {
        return unknownOutcome();
    }

    if (
        status === 'accepted' ||
        status === 'delivered'
    ) {
        if (
            value.retryable !== false ||
            typeof value.providerMessageId !== 'string' ||
            !/^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,254}$/.test(
                value.providerMessageId,
            ) ||
            value.failureCode != null
        ) {
            return unknownOutcome();
        }

        const outcome = Object.freeze({
            status,
            providerMessageId: value.providerMessageId,
            failureCode: null,
            retrySafe: false,
        });

        outcomes.add(outcome);

        return outcome;
    }

    /*
     * A generic rejected response is not sufficient proof
     * that another provider request is safe.
     */
    return unknownOutcome();
}

/**
 * Verify that an outcome was produced by this module.
 *
 * This establishes normalization provenance only.
 * It does not authenticate an external provider.
 */
export function assertNormalizedDeliveryProviderOutcome(
    outcome,
) {
    if (!outcomes.has(outcome)) {
        throw new TypeError(
            'Normalized provider outcome required.',
        );
    }

    return outcome;
}

export function classifyNormalizedProviderOutcome(
    outcome,
    {
        attemptCount,
        maxAttempts,
        now,
        expiresAt,
    },
) {
    if (!outcomes.has(outcome)) {
        throw new TypeError(
            'Normalized provider outcome required.',
        );
    }

    return classifyDeliveryRetry({
        providerOutcome: outcome.status,
        retrySafe: outcome.retrySafe,
        attemptCount,
        maxAttempts,
        now,
        expiresAt,
    });
}

export function getDeliveryOutcomeCapabilities() {
    return Object.freeze({
        structuralOutcomeNormalization: true,
        normalizationProvenanceAssertion: true,
        malformedOutcomeProtection: true,
        unknownOutcomeRetryProhibited: true,
        conservativeRejectionClassification: true,
        providerAuthenticityEstablished: false,
        providerSpecificRetryProof: false,
        persistenceAuthorization: false,
        runtimeVerified: false,
    });
}
