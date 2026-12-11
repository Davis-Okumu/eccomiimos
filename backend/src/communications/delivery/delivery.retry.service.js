import { randomInt } from 'node:crypto';

import {
    resolveDeliveryRetry,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

const retryDecisions = new WeakSet();
const persistencePlans = new WeakSet();

const RETRY_PERSISTENCE_ACTIVATION = Object.freeze({
    enabled: false,
    authenticatedEvidenceIntegrated: false,
    transactionalRepositoryIntegrated: false,
    messageSynchronizationIntegrated: false,
    campaignSynchronizationIntegrated: false,
    runtimeVerified: false,
});

const ALLOWED_OUTCOMES = Object.freeze([
    'accepted',
    'delivered',
    'rejected',
    'unknown',
]);

function normalizeAttemptLimits(
    attemptCount,
    maxAttempts,
) {
    if (
        !Number.isSafeInteger(attemptCount) ||
        !Number.isSafeInteger(maxAttempts) ||
        maxAttempts < 1 ||
        maxAttempts > 20 ||
        attemptCount < 0 ||
        attemptCount > maxAttempts
    ) {
        throw new TypeError(
            'Invalid delivery retry attempt limits.',
        );
    }

    return Object.freeze({
        attemptCount,
        maxAttempts,
    });
}

function assertRetryInput(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            'Delivery retry input required.',
        );
    }

    if (
        !ALLOWED_OUTCOMES.includes(
            input.providerOutcome,
        )
    ) {
        throw new TypeError(
            'Unsupported delivery provider outcome.',
        );
    }

    if (typeof input.retrySafe !== 'boolean') {
        throw new TypeError(
            'Explicit retry safety classification required.',
        );
    }

    if (
        input.retrySafe &&
        input.providerOutcome !== 'rejected'
    ) {
        throw new Error(
            'Only rejected outcomes may be retry-safe.',
        );
    }

    return normalizeAttemptLimits(
        input.attemptCount,
        input.maxAttempts,
    );
}

/**
 * Classification only.
 *
 * A structurally valid retry decision does not establish
 * that a provider rejected a request.
 */
export function classifyDeliveryRetry(input) {
    const limits = assertRetryInput(input);

    const decision = resolveDeliveryRetry({
        providerOutcome: input.providerOutcome,
        retrySafe: input.retrySafe,
        attemptCount: limits.attemptCount,
        maxAttempts: limits.maxAttempts,
        now: input.now,
        expiresAt: input.expiresAt,
        jitterRatio: randomInt(0, 10001) / 10000,
    });

    let proposedStatus;

    if (
        input.providerOutcome === 'unknown' ||
        decision.reconciliationRequired
    ) {
        proposedStatus = 'uncertain';
    } else if (decision.retryAllowed) {
        proposedStatus = 'retry_wait';
    } else if (
        input.providerOutcome === 'delivered'
    ) {
        proposedStatus = 'delivered';
    } else if (
        input.providerOutcome === 'accepted'
    ) {
        proposedStatus = 'accepted';
    } else {
        proposedStatus = 'failed';
    }

    if (
        proposedStatus === 'retry_wait' &&
        (
            input.providerOutcome !== 'rejected' ||
            input.retrySafe !== true ||
            limits.attemptCount >= limits.maxAttempts
        )
    ) {
        throw new Error(
            'Retry policy returned an unsafe decision.',
        );
    }

    const normalized = Object.freeze({
        ...decision,
        proposedStatus,
        persistenceAuthorized: false,
    });

    retryDecisions.add(normalized);

    return normalized;
}

export function assertDeliveryRetryDecision(
    decision,
) {
    if (!retryDecisions.has(decision)) {
        throw new TypeError(
            'Trusted retry classification required.',
        );
    }

    return decision;
}

/**
 * Prepare an immutable persistence intent.
 *
 * This plan must never be used as authenticated provider
 * evidence or as a substitute for database row locking.
 */
export function prepareDeliveryRetryPersistencePlan(
    decision,
) {
    assertDeliveryRetryDecision(decision);

    const status = decision.proposedStatus;

    if (
        ![
            'accepted',
            'delivered',
            'retry_wait',
            'uncertain',
            'failed',
        ].includes(status)
    ) {
        throw new Error(
            'Unsupported retry persistence status.',
        );
    }

    const retryRequested = status === 'retry_wait';

    if (
        retryRequested &&
        decision.retryAllowed !== true
    ) {
        throw new Error(
            'Retry persistence intent rejected.',
        );
    }

    const plan = Object.freeze({
        status,

        retryRequested,

        terminal:
            status === 'delivered' ||
            status === 'failed',

        reconciliationRequired:
            status === 'uncertain',

        authenticatedEvidenceRequired: true,

        authoritativeJobLockRequired: true,

        dispatchRecordLockRequired: true,

        databaseClockRevalidationRequired: true,

        leaseOwnershipRevalidationRequired: true,

        attemptLimitRevalidationRequired: true,

        messageSynchronizationRequired: true,

        campaignSynchronizationRequired: true,

        automaticResendAuthorized: false,

        persistenceAuthorized: false,

        deliveryAuthorized: false,
    });

    persistencePlans.add(plan);

    return plan;
}

export function assertDeliveryRetryPersistencePlan(
    plan,
) {
    if (!persistencePlans.has(plan)) {
        throw new TypeError(
            'Recognized retry persistence plan required.',
        );
    }

    return plan;
}

export function inspectDeliveryRetryReadiness() {
    const blockers = [];

    if (
        !RETRY_PERSISTENCE_ACTIVATION
            .authenticatedEvidenceIntegrated
    ) {
        blockers.push(
            'AUTHENTICATED_PROVIDER_EVIDENCE_REQUIRED',
        );
    }

    if (
        !RETRY_PERSISTENCE_ACTIVATION
            .transactionalRepositoryIntegrated
    ) {
        blockers.push(
            'TRANSACTIONAL_RETRY_REPOSITORY_REQUIRED',
        );
    }

    if (
        !RETRY_PERSISTENCE_ACTIVATION
            .messageSynchronizationIntegrated
    ) {
        blockers.push(
            'MESSAGE_SYNCHRONIZATION_REQUIRED',
        );
    }

    if (
        !RETRY_PERSISTENCE_ACTIVATION
            .campaignSynchronizationIntegrated
    ) {
        blockers.push(
            'CAMPAIGN_SYNCHRONIZATION_REQUIRED',
        );
    }

    if (
        !RETRY_PERSISTENCE_ACTIVATION.runtimeVerified
    ) {
        blockers.push(
            'RUNTIME_VERIFICATION_REQUIRED',
        );
    }

    if (!RETRY_PERSISTENCE_ACTIVATION.enabled) {
        blockers.push(
            'RETRY_PERSISTENCE_DISABLED',
        );
    }

    return Object.freeze({
        ready: blockers.length === 0,
        blockers: Object.freeze(blockers),
        automaticResendAuthorized: false,
        deliveryAuthorized: false,
    });
}

export async function persistDeliveryRetryDecision() {
    assertDeliveryActivationAllowed();

    const readiness = inspectDeliveryRetryReadiness();

    if (!readiness.ready) {
        throw new Error(
            'Delivery retry persistence is disabled.',
        );
    }

    /*
     * Fail closed until a transactional repository
     * and authenticated evidence contract are connected.
     */
    throw new Error(
        'Transactional retry persistence unavailable.',
    );
}

export function getDeliveryRetryCapabilities() {
    return Object.freeze({
        boundedExponentialBackoff: true,
        randomizedRetryJitter: true,
        attemptExhaustionClassification: true,
        expiryAwareRetryClassification: true,
        uncertainOutcomeRetryProhibited: true,

        strictAttemptLimitValidation: true,
        explicitRetrySafetyValidation: true,
        immutableRetryDecisionProvenance: true,
        immutablePersistencePlans: true,
        terminalOutcomeClassification: true,
        centralizedRetryReadiness: true,

        trustedProviderOutcomeIntegration: false,
        retryPersistenceIntegrated: false,
        terminalFailurePersistenceIntegrated: false,
        messageSynchronizationIntegrated: false,
        campaignSynchronizationIntegrated: false,

        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });
}
