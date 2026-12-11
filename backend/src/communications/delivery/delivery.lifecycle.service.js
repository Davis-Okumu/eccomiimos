import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertDeliveryActivationAllowed,
    normalizeDeliveryLeaseIdentity,
} from './delivery.policy.js';

import {
    assertDeliveryPublicId,
} from './delivery.repository.js';

import {
    markDispatchStarted,
    persistDispatchUncertainty,
    persistConfirmedProviderResult,
} from './delivery.lifecycle.repository.js';

import {
    assertNormalizedDeliveryProviderOutcome,
} from './delivery.outcome.service.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

/**
 * Normalize dispatch identity without retaining
 * arbitrary caller-supplied properties.
 */
function normalizeDispatchIdentity(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            'Dispatch identity is required.',
        );
    }

    return Object.freeze({
        lease: normalizeDeliveryLeaseIdentity(
            input.lease,
        ),

        dispatchPublicId: assertDeliveryPublicId(
            input.dispatchPublicId,
        ),
    });
}

/**
 * Persist dispatch commencement before any external
 * provider operation is permitted.
 *
 * This service does not perform provider requests.
 */
export async function beginDeliveryDispatch(input) {
    assertDeliveryActivationAllowed();

    const identity = normalizeDispatchIdentity(input);

    const result = await withTransaction(
        async (connection) => {
            const started = await markDispatchStarted(
                identity,
                connection,
            );

            if (
                !started ||
                started.status !== 'dispatching' ||
                started.dispatchPublicId !==
                    identity.dispatchPublicId
            ) {
                throw new Error(
                    'Dispatch commencement was not persisted.',
                );
            }

            return started;
        },
        transactionOptions,
    );

    return Object.freeze({
        dispatchPublicId: result.dispatchPublicId,
        status: 'dispatching',
        commencementPersisted: true,
        providerRequests: 0,
        providerExecutionAuthorized: false,
    });
}

/**
 * Persist uncertainty after an interrupted or ambiguous
 * provider operation.
 *
 * Uncertainty must never authorize automatic retry.
 */
export async function recordDeliveryDispatchUncertainty(
    input,
) {
    assertDeliveryActivationAllowed();

    const identity = normalizeDispatchIdentity(input);

    await withTransaction(
        async (connection) => {
            await persistDispatchUncertainty(
                identity,
                connection,
            );
        },
        transactionOptions,
    );

    return Object.freeze({
        dispatchPublicId: identity.dispatchPublicId,
        status: 'uncertain',
        uncertaintyPersisted: true,
        automaticRetryAllowed: false,
        reconciliationRequired: true,
        providerRequests: 0,
    });
}

/**
 * Validate an already-normalized outcome.
 *
 * Normalization provenance does not establish external
 * provider authenticity.
 */
function assertConfirmedOutcome(outcome) {
    assertNormalizedDeliveryProviderOutcome(outcome);

    if (
        !outcome ||
        !['accepted', 'delivered'].includes(
            outcome.status,
        ) ||
        typeof outcome.providerMessageId !== 'string' ||
        outcome.providerMessageId.length === 0 ||
        outcome.retrySafe !== false
    ) {
        throw new TypeError(
            'Confirmed provider outcome required.',
        );
    }

    return outcome;
}

/**
 * Persist a confirmed provider outcome and synchronize
 * its associated communication message.
 *
 * This boundary remains unavailable until authenticated
 * provider evidence is integrated.
 */
export async function recordConfirmedDeliveryProviderOutcome(
    input,
) {
    assertDeliveryActivationAllowed();

    const identity = normalizeDispatchIdentity(input);

    const outcome = assertConfirmedOutcome(
        input.outcome,
    );

    /*
     * A normalized object is not sufficient evidence
     * of a genuine provider response.
     *
     * Do not remove this guard until the provider
     * transport establishes authenticated evidence
     * bound to this dispatch identity.
     */
    throw new Error(
        'Authenticated provider evidence integration required.',
    );
}

/**
 * Internal transaction boundary reserved for the
 * authenticated provider outcome adapter.
 *
 * Intentionally not exported or connected to callers
 * before authenticated evidence integration.
 */
async function persistConfirmedOutcomeTransaction(
    identity,
    outcome,
) {
    assertDeliveryActivationAllowed();

    return withTransaction(
        async (connection) => {
            const result =
                await persistConfirmedProviderResult(
                    {
                        lease: identity.lease,
                        dispatchPublicId:
                            identity.dispatchPublicId,
                        outcome,
                    },
                    connection,
                );

            if (
                !result ||
                typeof result !== 'object'
            ) {
                throw new Error(
                    'Provider outcome persistence was not confirmed.',
                );
            }

            return result;
        },
        transactionOptions,
    );
}

/**
 * Report implementation readiness without claiming
 * that delivery has been activated or runtime-tested.
 */
export function getDeliveryLifecycleServiceCapabilities() {
    return Object.freeze({
        transactionalDispatchCommencement: true,
        transactionalUncertaintyPersistence: true,
        confirmedOutcomeValidationPrepared: true,
        confirmedOutcomeTransactionPrepared: true,
        authenticatedProviderEvidenceIntegrated: false,
        confirmedOutcomeExecutionEnabled: false,
        retryPersistenceIntegrated: false,
        automaticRetryAfterUncertainty: false,
        providerRequestsEnabled: false,
        runtimeVerified: false,
        deliveryActivationReady: false,
    });
}
