import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertDeliveryActivationAllowed,
    normalizeDeliveryLeaseIdentity,
    assertDispatchFingerprint,
} from './delivery.policy.js';

import {
    lockOwnedDeliveryLease,
} from './delivery.lease.repository.js';

import {
    insertPreparedDispatchRecord,
    lockLatestDispatchRecord,
} from './delivery.dispatch.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

export async function inspectDispatchPreparation(
    lease,
) {
    const identity =
        normalizeDeliveryLeaseIdentity(lease);

    return withTransaction(
        async (connection) => {
            const job =
                await lockOwnedDeliveryLease(
                    identity,
                    connection,
                );

            if (!job) {
                return Object.freeze({
                    owned: false,
                    dispatchAllowed: false,
                });
            }

            const previous =
                await lockLatestDispatchRecord(
                    job.internal_id,
                    connection,
                );

            return Object.freeze({
                owned: true,
                jobStatus: job.status,
                previousDispatchStatus:
                    previous?.status ?? null,
                dispatchAllowed: false,
            });
        },
        transactionOptions,
    );
}

export async function prepareDeliveryDispatch(input) {
    assertDeliveryActivationAllowed();

    const identity =
        normalizeDeliveryLeaseIdentity(input.lease);

    assertDispatchFingerprint(
        input.requestFingerprint,
    );

    return withTransaction(
        async (connection) => {
            const job =
                await lockOwnedDeliveryLease(
                    identity,
                    connection,
                );

            if (!job || job.status !== 'leased') {
                throw new Error(
                    'Current delivery lease unavailable.',
                );
            }

            return insertPreparedDispatchRecord(
                {
                    lease: identity,
                    provider: input.provider,
                    providerAccountKey:
                        input.providerAccountKey,
                    requestFingerprint:
                        input.requestFingerprint,
                },
                job,
                connection,
            );
        },
        transactionOptions,
    );
}

export async function executeProviderDispatch() {
    assertDeliveryActivationAllowed();
}

export function getDeliveryDispatchCapabilities() {
    return Object.freeze({
        dispatchPreparationInspection: true,
        persistentAttemptPreparation: true,
        deterministicIdempotencyKey: true,
        previousAttemptInspection: true,
        providerRequestFingerprintValidation: true,
        providerRequestFingerprintDerivation: false,
        dispatchStartTransitionIntegrated: false,
        providerResultPersistenceIntegrated: false,
        providerDispatchEnabled: false,
        runtimeVerified: false,
    });
}
