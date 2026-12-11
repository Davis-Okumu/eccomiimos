import {
    reconcileTerminalCampaignRecovery,
} from './campaign.recovery-state.repository.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    createCampaignLifecycleService,
} from './campaign.lifecycle.service.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    discoverCampaignRecoveryCandidates,
    acquireCampaignRecoveryLease,
    persistCampaignRecoveryFailure,
    inspectCampaignRecoveryState,
} from './campaign.recovery-state.repository.js';

const OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const COUNTERS = Object.freeze([
    'inspectedCount',
    'cancelledCount',
    'expiredCount',
    'releasedCount',
    'uncertainCount',
    'abandonedCount',
    'manualReviewCount',
]);

function result(fields = {}) {
    return Object.freeze({
        processedBatches: 0,
        inspectedCount: 0,
        cancelledCount: 0,
        expiredCount: 0,
        releasedCount: 0,
        uncertainCount: 0,
        abandonedCount: 0,
        manualReviewCount: 0,

        changed: false,
        scanExhausted: false,
        stopped: false,
        continuationRequired: false,
        completionReassessed: false,
        completionReassessmentFailed: false,
        cancellationReconciled: false,
        checkpointPersisted: false,

        ...fields,

        providerRequests: 0,
        automaticRetryAllowed: false,
        deliveryAuthorized: false,
    });
}

function assertRunning(signal) {
    if (signal?.aborted) {
        throw new Error(
            'Campaign recovery execution aborted.',
        );
    }
}

function normalizeBatchSize(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 100
    ) {
        throw new TypeError(
            'Invalid persistent recovery batch size.',
        );
    }

    return value;
}

function validateBatch(batch, limit, lease) {
    if (
        !batch ||
        batch.deliveryAuthorized !== false ||
        batch.checkpointPersisted !== true
    ) {
        throw new Error(
            'Transactional recovery checkpoint unavailable.',
        );
    }

    for (const name of COUNTERS) {
        if (
            !Number.isSafeInteger(batch[name]) ||
            batch[name] < 0
        ) {
            throw new Error(
                'Invalid persistent recovery accounting.',
            );
        }
    }

    const classified =
        batch.cancelledCount +
        batch.expiredCount +
        batch.releasedCount +
        batch.uncertainCount +
        batch.manualReviewCount;

    if (
        classified !== batch.inspectedCount ||
        batch.inspectedCount > limit
    ) {
        throw new Error(
            'Persistent recovery accounting mismatch.',
        );
    }

    if (
        typeof batch.nextCursor !== 'string' ||
        BigInt(batch.nextCursor) < BigInt(lease.cursor)
    ) {
        throw new Error(
            'Persistent recovery cursor regressed.',
        );
    }

    return batch;
}

export function createCampaignRecoveryCoordinator({
    secret,
} = {}) {
    const lifecycle =
        createCampaignLifecycleService({
            secret,
        });

    const activeCampaigns = new Set();

    let stopping = false;

    async function discoverCandidates({
        limit = 25,
        signal,
    } = {}) {
        assertCampaignActivationAllowed();
        assertRunning(signal);

        if (stopping) {
            return Object.freeze([]);
        }

        return withTransaction(
            (connection) =>
                discoverCampaignRecoveryCandidates(
                    { limit },
                    connection,
                ),
            OPTIONS,
        );
    }

    async function recoverCampaign({
        publicId,
        batchSize = 50,
        signal,
    }) {
        assertCampaignActivationAllowed();
        assertRunning(signal);

        const campaignPublicId =
            normalizeCampaignPublicId(publicId);

        const limit =
            normalizeBatchSize(batchSize);

        if (
            stopping ||
            activeCampaigns.has(campaignPublicId)
        ) {
            return result({
                campaignPublicId,
                stopped: stopping,
                nextCursor: '0',
                reason: stopping
                    ? 'recovery_stopping'
                    : 'recovery_already_running',
            });
        }

        activeCampaigns.add(campaignPublicId);

        let lease = null;
        let checkpointCommitted = false;

        try {
            assertRunning(signal);

            const terminalBeforeRecovery =
                await withTransaction(
                    (connection) =>
                        reconcileTerminalCampaignRecovery(
                            campaignPublicId,
                            connection,
                        ),
                    OPTIONS,
                );

            if (terminalBeforeRecovery.finalized === true) {
                return result({
                    campaignPublicId,
                    nextCursor: '0',
                    scanExhausted: true,
                    continuationRequired: false,
                    terminalFinalized: true,
                    cancellationReconciled:
                        terminalBeforeRecovery.campaignStatus ===
                            'cancelled',
                    reason: 'recovery_already_terminal',
                });
            }

            assertRunning(signal);

            if (stopping) {
                return result({
                    campaignPublicId,
                    nextCursor: '0',
                    stopped: true,
                    reason: 'recovery_stopping',
                });
            }

            const ownership =
                await withTransaction(
                    (connection) =>
                        acquireCampaignRecoveryLease(
                            {
                                campaignPublicId,
                                leaseSeconds: 120,
                            },
                            connection,
                        ),
                    OPTIONS,
                );

            if (ownership.acquired !== true) {
                return result({
                    campaignPublicId,
                    nextCursor: '0',
                    reason: ownership.reason,
                });
            }

            lease = ownership.lease;

            assertRunning(signal);

            if (stopping) {
                throw new Error(
                    'Campaign recovery is stopping.',
                );
            }

            const rawBatch =
                await lifecycle.recoverCampaignRecipients({
                    publicId: campaignPublicId,
                    limit,
                    afterId: lease.cursor,
                    recoveryLease: lease,
                    signal,
                });

            checkpointCommitted =
                rawBatch.checkpointPersisted === true;

            const batch =
                validateBatch(
                    rawBatch,
                    limit,
                    lease,
                );

            let completionReassessed = false;
            let completionReassessmentFailed = false;
            let terminalFinalized = false;

            if (
                !stopping &&
                !signal?.aborted &&
                batch.scanExhausted === true &&
                batch.cancellationReconciled !== true
            ) {
                try {
                    await lifecycle.completeCampaign(
                        campaignPublicId,
                    );

                    completionReassessed = true;
                } catch {
                    completionReassessmentFailed = true;
                }
            }

            if (
                !stopping &&
                !signal?.aborted &&
                !completionReassessmentFailed &&
                (
                    batch.scanExhausted === true ||
                    batch.cancellationReconciled === true
                )
            ) {
                try {
                    const terminal =
                        await withTransaction(
                            (connection) =>
                                reconcileTerminalCampaignRecovery(
                                    campaignPublicId,
                                    connection,
                                ),
                            OPTIONS,
                        );

                    terminalFinalized =
                        terminal.finalized === true;
                } catch {
                    completionReassessmentFailed = true;
                }
            }

            return result({
                campaignPublicId,

                processedBatches: 1,

                inspectedCount:
                    batch.inspectedCount,

                cancelledCount:
                    batch.cancelledCount,

                expiredCount:
                    batch.expiredCount,

                releasedCount:
                    batch.releasedCount,

                uncertainCount:
                    batch.uncertainCount,

                abandonedCount:
                    batch.abandonedCount,

                manualReviewCount:
                    batch.manualReviewCount,

                changed:
                    batch.changed === true,

                nextCursor:
                    batch.nextCursor,

                persistedCursor:
                    batch.persistedCursor,

                scanExhausted:
                    batch.scanExhausted === true,

                continuationRequired:
                    !terminalFinalized &&
                    batch.scanExhausted !== true,

                checkpointPersisted: true,

                cancellationReconciled:
                    batch.cancellationReconciled === true,

                completionReassessed,
                completionReassessmentFailed,
                terminalFinalized,

                stopped:
                    stopping || signal?.aborted === true,

                recoveryDelaySeconds:
                    batch.recoveryDelaySeconds,
            });
        } catch {
            if (lease && !checkpointCommitted) {
                try {
                    await withTransaction(
                        (connection) =>
                            persistCampaignRecoveryFailure(
                                lease,
                                connection,
                            ),
                        OPTIONS,
                    );
                } catch {
                    // Ownership may have expired or moved.
                    // Do not overwrite another worker's state.
                }
            }

            throw new Error(
                'Persistent campaign recovery failed.',
            );
        } finally {
            activeCampaigns.delete(
                campaignPublicId,
            );
        }
    }

    async function inspectRecovery(publicId) {
        assertCampaignActivationAllowed();

        return withTransaction(
            (connection) =>
                inspectCampaignRecoveryState(
                    publicId,
                    connection,
                ),
            OPTIONS,
        );
    }

    function requestShutdown() {
        stopping = true;
    }

    function inspectState() {
        return Object.freeze({
            stopping,
            activeCampaignCount:
                activeCampaigns.size,
            drained:
                activeCampaigns.size === 0,
        });
    }

    return Object.freeze({
        discoverCandidates,
        recoverCampaign,
        inspectRecovery,
        requestShutdown,
        inspectState,
    });
}

export function getCampaignRecoveryCoordinatorCapabilities() {
    return Object.freeze({
        persistentOwnershipIntegrated: true,
        transactionalCheckpointIntegrated: true,
        persistentCursorAuthority: true,
        boundedSingleBatchExecution: true,
        failureBackoffIntegrated: true,
        candidateDiscoveryIntegrated: true,
        operationalInspectionIntegrated: true,
        localConcurrencyProtection: true,
        shutdownAwareness: true,

        automaticSuccessorEnqueue: false,
        automaticSchedulingEnabled: false,
        completedStateFinalizationIntegrated: true,
        providerRequestsEnabled: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
