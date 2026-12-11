import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    normalizeDeliveryClaimOptions,
    normalizeDeliveryLeaseIdentity,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

import {
    lockClaimableDeliveryJobs,
    assignDeliveryLease,
    lockOwnedDeliveryLease,
    renewOwnedDeliveryLease,
} from './delivery.lease.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

export async function claimDeliveryJobs(input) {
    assertDeliveryActivationAllowed();

    const options =
        normalizeDeliveryClaimOptions(input);

    return withTransaction(
        async (connection) => {
            const jobs =
                await lockClaimableDeliveryJobs(
                    options,
                    connection,
                );

            const leases = [];

            for (const job of jobs) {
                leases.push(
                    await assignDeliveryLease(
                        job,
                        options,
                        connection,
                    ),
                );
            }

            return Object.freeze(leases);
        },
        transactionOptions,
    );
}

export async function inspectDeliveryLease(input) {
    const identity =
        normalizeDeliveryLeaseIdentity(input);

    return withTransaction(
        async (connection) => {
            const job =
                await lockOwnedDeliveryLease(
                    identity,
                    connection,
                );

            return Object.freeze({
                owned: job !== null,
                status: job?.status ?? null,
                dispatchAllowed: false,
            });
        },
        transactionOptions,
    );
}

export async function renewDeliveryLease(
    input,
    leaseSeconds,
) {
    assertDeliveryActivationAllowed();

    const identity =
        normalizeDeliveryLeaseIdentity(input);

    return withTransaction(
        async (connection) =>
            renewOwnedDeliveryLease(
                identity,
                leaseSeconds,
                connection,
            ),
        transactionOptions,
    );
}

export function getDeliveryLeaseCapabilities() {
    return Object.freeze({
        transactionalClaimStatements: true,
        skipLockedClaimPreparation: true,
        leaseTokenFencing: true,
        leaseVersionFencing: true,
        leaseRenewalPrepared: true,
        ownershipInspection: true,
        workerActivationReady: false,
        runtimeVerified: false,
    });
}
