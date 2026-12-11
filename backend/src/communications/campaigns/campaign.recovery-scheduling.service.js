import {
    reconcileTerminalCampaignRecovery,
} from './campaign.recovery-state.repository.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import { randomUUID } from 'node:crypto';

import {
    JOB_TYPE,
    JOB_PRIORITY,
} from '../../jobs/job.constants.js';

import {
    enqueueJob,
} from '../../jobs/job.repository.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    discoverCampaignRecoveryCandidates,
} from './campaign.recovery-state.repository.js';

const OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const LIMITS = Object.freeze({
    defaultCandidates: 25,
    maximumCandidates: 100,
    defaultBatchSize: 50,
    maximumBatchSize: 100,
    maximumJobAttempts: 3,
});

const RECOVERABLE_STATUSES = new Set([
    'scheduled',
    'processing',
    'cancelled',
]);

function result(fields = {}) {
    return Object.freeze({
        ...fields,
        providerRequests: 0,
        automaticRetryAllowed: false,
        deliveryAuthorized: false,
    });
}

function assertInteger(
    value,
    minimum,
    maximum,
) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new RangeError(
            'Invalid recovery scheduling limit.',
        );
    }

    return value;
}

function assertSignal(signal) {
    if (signal?.aborted) {
        throw new Error(
            'Campaign recovery scheduling aborted.',
        );
    }
}

function requireConnection(connection) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);
}

async function rows(
    connection,
    sql,
    parameters = [],
) {
    const [found] = await connection.execute(
        sql,
        parameters,
    );

    if (!Array.isArray(found)) {
        throw new Error(
            'Invalid recovery scheduling query result.',
        );
    }

    return found;
}

async function mutate(
    connection,
    sql,
    parameters = [],
) {
    const [changed] = await connection.execute(
        sql,
        parameters,
    );

    if (
        !changed ||
        !Number.isSafeInteger(
            changed.affectedRows,
        ) ||
        changed.affectedRows < 0
    ) {
        throw new Error(
            'Invalid recovery scheduling mutation result.',
        );
    }

    return changed;
}

async function lockCampaign(
    publicId,
    connection,
) {
    const campaigns = await rows(
        connection,
        `
        SELECT
            CAST(id AS CHAR) AS campaign_id,
            public_id,
            status
        FROM communication_campaigns
        WHERE public_id = ?
        FOR UPDATE
        `,
        [publicId],
    );

    if (campaigns.length !== 1) {
        return null;
    }

    return campaigns[0];
}

async function lockSnapshot(
    campaignId,
    connection,
) {
    const snapshots = await rows(
        connection,
        `
        SELECT
            CAST(id AS CHAR) AS snapshot_id
        FROM communication_campaign_snapshots
        WHERE campaign_id = ?
        LIMIT 2
        FOR UPDATE
        `,
        [campaignId],
    );

    if (snapshots.length !== 1) {
        return null;
    }

    return snapshots[0];
}

async function lockRecoveryState(
    campaignId,
    connection,
) {
    const states = await rows(
        connection,
        `
        SELECT
            status,
            CAST(cursor_id AS CHAR) AS cursor_id,
            CAST(lease_version AS CHAR) AS lease_version,
            CASE
                WHEN status = 'idle'
                AND next_recovery_at <= UTC_TIMESTAMP(6)
                THEN 1

                WHEN status = 'running'
                AND lease_expires_at <= UTC_TIMESTAMP(6)
                THEN 1

                ELSE 0
            END AS recovery_due
        FROM communication_campaign_recovery
        WHERE campaign_id = ?
        FOR UPDATE
        `,
        [campaignId],
    );

    if (states.length > 1) {
        throw new Error(
            'Duplicate campaign recovery state.',
        );
    }

    return states[0] ?? null;
}

// ============================================================
// Transactional recovery job enqueueing
// ============================================================

export async function enqueueCampaignRecovery(
    {
        campaignPublicId,
        batchSize = LIMITS.defaultBatchSize,
        signal,
    },
    connection,
) {
    requireConnection(connection);
    assertSignal(signal);

    const publicId =
        normalizeCampaignPublicId(
            campaignPublicId,
        );

    const limit = assertInteger(
        batchSize,
        1,
        LIMITS.maximumBatchSize,
    );

    const campaign = await lockCampaign(
        publicId,
        connection,
    );

    if (
        !campaign ||
        !RECOVERABLE_STATUSES.has(
            campaign.status,
        )
    ) {
        return result({
            enqueued: false,
            reason: 'campaign_not_recoverable',
        });
    }

    const snapshot = await lockSnapshot(
        campaign.campaign_id,
        connection,
    );

    if (!snapshot) {
        return result({
            enqueued: false,
            reason: 'snapshot_unavailable',
        });
    }

    const state = await lockRecoveryState(
        campaign.campaign_id,
        connection,
    );

    if (
        state &&
        Number(state.recovery_due) !== 1
    ) {
        return result({
            enqueued: false,
            reason: 'recovery_not_due',
        });
    }

    // The campaign parent lock serializes scheduling
    // operations for this campaign across processes.
    //
    // Check all existing recovery jobs, including jobs
    // created before this scheduling service existed.

    const existing = await rows(
        connection,
        `
        SELECT public_id
        FROM background_jobs
        WHERE job_type = ?
        AND status IN ('pending', 'running')
        AND JSON_UNQUOTE(
            JSON_EXTRACT(
                payload_json,
                '$.campaignPublicId'
            )
        ) = ?
        LIMIT 1
        FOR UPDATE
        `,
        [
            JOB_TYPE.CAMPAIGN_RECOVERY,
            publicId,
        ],
    );

    if (existing.length !== 0) {
        return result({
            enqueued: false,
            reason: 'recovery_job_already_active',
        });
    }

    assertSignal(signal);

    // Each new execution receives a distinct job key.
    // Terminal jobs are never restarted or overwritten.

    const jobKey =
        `campaign-recovery:${publicId}:${randomUUID()}`;

    if (jobKey.length > 100) {
        throw new Error(
            'Campaign recovery job key exceeds its limit.',
        );
    }

    await enqueueJob(
        {
            jobKey,

            jobType:
                JOB_TYPE.CAMPAIGN_RECOVERY,

            payload: {
                campaignPublicId: publicId,
                afterId: '0',
                batchSize: limit,
                maximumBatches: 1,
            },

            priority:
                JOB_PRIORITY.NORMAL,

            maxAttempts:
                LIMITS.maximumJobAttempts,

            availableAt:
                new Date(),
        },
        connection,
    );

    return result({
        enqueued: true,
        campaignPublicId: publicId,
    });
}

// ============================================================
// Completed campaign recovery reconciliation
// ============================================================

export async function reconcileCompletedRecoveryState(
    campaignPublicId,
    connection,
) {
    requireConnection(connection);

    const publicId =
        normalizeCampaignPublicId(campaignPublicId);

    const terminal =
        await reconcileTerminalCampaignRecovery(
            publicId,
            connection,
        );

    return result({
        reconciled:
            terminal.finalized === true &&
            terminal.changed === true,

        finalized:
            terminal.finalized === true,

        campaignPublicId:
            publicId,

        reason:
            terminal.reason ??
            (
                terminal.changed === true
                    ? 'recovery_finalized'
                    : 'recovery_already_terminal'
            ),
    });
}

async function discoverCompletedCandidates(
    limit,
    connection,
) {
    requireConnection(connection);

    const candidates = await rows(
        connection,
        `
        SELECT c.public_id
        FROM communication_campaigns c
        INNER JOIN communication_campaign_recovery r
            ON r.campaign_id = c.id
        WHERE c.status = 'completed'
        AND (
            r.status IN ('idle', 'paused')
            OR (
                r.status = 'running'
                AND r.lease_expires_at <= UTC_TIMESTAMP(6)
            )
        )
        ORDER BY c.id
        LIMIT ?
        `,
        [limit],
    );

    return Object.freeze(
        candidates.map(
            (candidate) =>
                normalizeCampaignPublicId(
                    candidate.public_id,
                ),
        ),
    );
}

// ============================================================
// Bounded scheduling orchestration
// ============================================================

export function createCampaignRecoverySchedulingService({
    onEvent = () => {},
} = {}) {
    if (typeof onEvent !== 'function') {
        throw new TypeError(
            'Recovery scheduling event callback is invalid.',
        );
    }

    let stopping = false;
    let running = false;

    function emit(event) {
        try {
            const reported = onEvent(event);
            Promise.resolve(reported).catch(() => {});
        } catch {
            // Reporting must not change transaction outcomes.
        }
    }

    async function runPass({
        limit = LIMITS.defaultCandidates,
        batchSize = LIMITS.defaultBatchSize,
        signal,
    } = {}) {
        assertCampaignActivationAllowed();
        assertSignal(signal);

        assertInteger(
            limit,
            1,
            LIMITS.maximumCandidates,
        );

        assertInteger(
            batchSize,
            1,
            LIMITS.maximumBatchSize,
        );

        if (stopping || running) {
            return result({
                executed: false,
                reason: stopping
                    ? 'scheduler_stopping'
                    : 'scheduler_already_running',
            });
        }

        running = true;

        const summary = {
            executed: true,
            discoveredCount: 0,
            enqueuedCount: 0,
            skippedCount: 0,
            failedCount: 0,
            completedCandidateCount: 0,
            reconciledCount: 0,
            terminalSkippedCount: 0,
            terminalFailedCount: 0,
            stopped: false,
        };

        try {
            const candidates =
                await withTransaction(
                    (connection) =>
                        discoverCampaignRecoveryCandidates(
                            { limit },
                            connection,
                        ),
                    OPTIONS,
                );

            summary.discoveredCount =
                candidates.length;

            for (const candidate of candidates) {
                if (
                    stopping ||
                    signal?.aborted
                ) {
                    summary.stopped = true;
                    break;
                }

                try {
                    const scheduled =
                        await withTransaction(
                            (connection) =>
                                enqueueCampaignRecovery(
                                    {
                                        campaignPublicId:
                                            candidate.campaignPublicId,

                                        batchSize,
                                        signal,
                                    },
                                    connection,
                                ),
                            OPTIONS,
                        );

                    if (scheduled.enqueued) {
                        summary.enqueuedCount++;
                    } else {
                        summary.skippedCount++;
                    }
                } catch {
                    summary.failedCount++;
                }
            }

            if (
                !stopping &&
                !signal?.aborted
            ) {
                const completed =
                    await withTransaction(
                        (connection) =>
                            discoverCompletedCandidates(
                                limit,
                                connection,
                            ),
                        OPTIONS,
                    );

                summary.completedCandidateCount =
                    completed.length;

                for (const publicId of completed) {
                    if (
                        stopping ||
                        signal?.aborted
                    ) {
                        summary.stopped = true;
                        break;
                    }

                    try {
                        const reconciled =
                            await withTransaction(
                                (connection) =>
                                    reconcileCompletedRecoveryState(
                                        publicId,
                                        connection,
                                    ),
                                OPTIONS,
                            );

                        if (reconciled.reconciled) {
                            summary.reconciledCount++;
                        } else {
                            summary.terminalSkippedCount++;
                        }
                    } catch {
                        summary.terminalFailedCount++;
                    }
                }
            }

            summary.stopped =
                summary.stopped ||
                stopping ||
                signal?.aborted === true;

            const finalResult = result(summary);

            emit(finalResult);

            return finalResult;
        } finally {
            running = false;
        }
    }

    function requestShutdown() {
        stopping = true;
    }

    function inspectState() {
        return Object.freeze({
            stopping,
            running,
            drained: !running,
        });
    }

    return Object.freeze({
        runPass,
        requestShutdown,
        inspectState,
    });
}

export function getCampaignRecoverySchedulingCapabilities() {
    return Object.freeze({
        persistentCandidateDiscoveryIntegrated: true,
        transactionalEnqueueIntegrated: true,
        campaignParentLockingIntegrated: true,
        snapshotValidationIntegrated: true,
        persistentEligibilityRecheckIntegrated: true,
        activeJobDuplicateDetectionIntegrated: true,
        distinctExecutionKeysIntegrated: true,
        completedRecoveryReconciliationIntegrated: true,
        boundedSchedulingPassesIntegrated: true,
        localSchedulerConcurrencyProtection: true,
        shutdownAwareness: true,
        aggregateOperationalReporting: true,

        centralSchedulerIntegrated: true,
        centralLifecycleShutdownIntegrated: true,
        centralLifecycleDrainVerificationIntegrated: true,
        activeJobExclusionBeforeCandidateLimit: true,
        dueTimeFirstCandidateOrdering: true,
        cancelledRecoveryFinalizationIntegrated: false,
        administrativeMutationIntegrated: false,
        automaticSchedulingEnabled: false,
        providerRequestsEnabled: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
