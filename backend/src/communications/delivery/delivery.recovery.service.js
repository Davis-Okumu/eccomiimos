import {
    lockExpiredDeliveryJob,
    persistExpiredDispatchUncertainty,
    persistExpiredPreparedAttempt,
} from './delivery.recovery.repository.js';

import {
    queryRows,
} from '../../database/query.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    classifyExpiredDeliveryLease,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

import {
    lockLatestDispatchRecord,
} from './delivery.dispatch.repository.js';

function normalizeBatchSize(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 100
    ) {
        throw new TypeError(
            'Invalid recovery batch size.',
        );
    }

    return value;
}

export function classifyDeliveryRecovery(
    jobStatus,
    dispatchStatus,
) {
    const lease =
        classifyExpiredDeliveryLease(jobStatus);

    if (!lease.recoveryCandidate) {
        return Object.freeze({
            recoveryCandidate: false,
            automaticRetryAllowed: false,
            reconciliationRequired: false,
        });
    }

    const unresolvedDispatch =
        dispatchStatus !== null &&
        ![
            'rejected',
            'abandoned',
        ].includes(dispatchStatus);

    return Object.freeze({
        recoveryCandidate: true,

        reconciliationRequired:
            lease.reconciliationRequired ||
            unresolvedDispatch,

        automaticRetryAllowed: false,

        recoveryMutationAllowed: false,

        reason:
            lease.reconciliationRequired ||
            unresolvedDispatch
                ? 'RECONCILIATION_REQUIRED'
                : 'LEASE_INSPECTION_REQUIRED',
    });
}

export async function inspectExpiredDeliveryLeases(
    batchSize = 20,
) {
    normalizeBatchSize(batchSize);

    return withTransaction(
        async (connection) => {
            const jobs = await queryRows(
                `
                SELECT
                    CAST(id AS CHAR) AS internal_id,
                    public_id,
                    status
                FROM communication_delivery_jobs
                WHERE status IN ('leased', 'dispatching')
                  AND lease_expires_at <= UTC_TIMESTAMP(6)
                ORDER BY lease_expires_at ASC, id ASC
                LIMIT ?
                FOR UPDATE SKIP LOCKED
                `,
                [batchSize],
                connection,
            );

            const results = [];

            for (const job of jobs) {
                const dispatch =
                    await lockLatestDispatchRecord(
                        job.internal_id,
                        connection,
                    );

                results.push(
                    Object.freeze({
                        jobPublicId: job.public_id,
                        jobStatus: job.status,
                        dispatchStatus:
                            dispatch?.status ?? null,

                        ...classifyDeliveryRecovery(
                            job.status,
                            dispatch?.status ?? null,
                        ),
                    }),
                );
            }

            return Object.freeze(results);
        },
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
        },
    );
}

/**
 * Recover expired dispatches without repeating an
 * external provider request.
 *
 * Each candidate is revalidated in its own transaction.
 * An uncertain dispatch is never treated as retry-safe.
 */
export async function recoverExpiredDeliveryLeases(
    batchSize = 20,
) {
    assertDeliveryActivationAllowed();

    normalizeBatchSize(batchSize);

    const candidates =
        await inspectExpiredDeliveryLeases(batchSize);

    if (
        !Array.isArray(candidates) ||
        candidates.length > batchSize
    ) {
        throw new Error(
            'Invalid delivery recovery candidate batch.',
        );
    }

    const summary = {
        inspectedCount: candidates.length,
        recoveredCount: 0,
        uncertainCount: 0,
        manualReconciliationCount: 0,
        inspectionRequiredCount: 0,
        skippedCount: 0,
        automaticRetryCount: 0,
        preparedRetryScheduledCount: 0,
        preparedTerminalCount: 0,
        providerRequestCount: 0,
    };

    for (const candidate of candidates) {
        const outcome = await withTransaction(
            async (connection) => {
                const job = await lockExpiredDeliveryJob(
                    candidate.jobPublicId,
                    connection,
                );

                // Another worker may have renewed the lease
                // or completed the delivery since inspection.
                if (!job) {
                    return 'skipped';
                }

                const dispatch =
                    await lockLatestDispatchRecord(
                        job.internal_id,
                        connection,
                    );

                const classification =
                    classifyDeliveryRecovery(
                        job.status,
                        dispatch?.status ?? null,
                    );

                if (!classification.recoveryCandidate) {
                    return 'skipped';
                }

                // A leased job is not automatically reset.
                // Prepared-attempt recovery requires a
                // separately verified transition contract.
                if (job.status === 'leased') {
                    if (
                        !dispatch ||
                        dispatch.status !== 'prepared' ||
                        dispatch.dispatch_started_at !== null ||
                        dispatch.lease_version !== job.lease_version ||
                        Number(dispatch.attempt_number) !==
                            Number(job.attempt_count)
                    ) {
                        return classification.reconciliationRequired
                            ? 'manual_reconciliation'
                            : 'inspection_required';
                    }

                    const result =
                        await persistExpiredPreparedAttempt(
                            candidate.jobPublicId,
                            connection,
                        );

                    if (
                        result?.changed === true &&
                        result.outcome === 'retry_scheduled' &&
                        result.retryAllowed === true
                    ) {
                        return 'prepared_retry_scheduled';
                    }

                    if (
                        result?.changed === true &&
                        result.outcome === 'prepared_terminal' &&
                        result.retryAllowed === false &&
                        result.messageSynchronizationComplete === true &&
                        ['failed', 'expired'].includes(result.status)
                    ) {
                        return 'prepared_terminal';
                    }

                    if (
                        result?.changed === false &&
                        result.retryAllowed === false &&
                        [
                            'skipped',
                            'manual_reconciliation',
                        ].includes(result.outcome)
                    ) {
                        return result.outcome;
                    }

                    throw new Error(
                        'Invalid prepared recovery result.',
                    );
                }

                if (job.status !== 'dispatching') {
                    return 'skipped';
                }

                // Never mutate an inconsistent attempt history.
                if (
                    !dispatch ||
                    dispatch.status !== 'dispatching' ||
                    dispatch.lease_version !== job.lease_version ||
                    Number(dispatch.attempt_number) !==
                        Number(job.attempt_count)
                ) {
                    return 'manual_reconciliation';
                }

                const result =
                    await persistExpiredDispatchUncertainty(
                        candidate.jobPublicId,
                        connection,
                    );

                if (!result || result.retryAllowed !== false) {
                    throw new Error(
                        'Invalid delivery recovery mutation result.',
                    );
                }

                if (result.changed === false) {
                    return 'skipped';
                }

                if (
                    result.changed !== true ||
                    result.status !== 'uncertain'
                ) {
                    throw new Error(
                        'Unexpected delivery recovery outcome.',
                    );
                }

                return 'uncertain';
            },
            {
                isolationLevel:
                    TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
            },
        );

        switch (outcome) {
            case 'prepared_terminal':
                summary.preparedTerminalCount++;
                summary.recoveredCount++;
                break;

            case 'prepared_retry_scheduled':
                summary.recoveredCount++;
                summary.preparedRetryScheduledCount++;
                break;

            case 'uncertain':
                summary.recoveredCount++;
                summary.uncertainCount++;
                break;

            case 'manual_reconciliation':
                summary.manualReconciliationCount++;
                break;

            case 'inspection_required':
                summary.inspectionRequiredCount++;
                break;

            case 'skipped':
                summary.skippedCount++;
                break;

            default:
                throw new Error(
                    'Unrecognized delivery recovery outcome.',
                );
        }
    }

    const accountedCount =
        summary.recoveredCount +
        summary.manualReconciliationCount +
        summary.inspectionRequiredCount +
        summary.skippedCount;

    if (accountedCount !== summary.inspectedCount) {
        throw new Error(
            'Delivery recovery accounting mismatch.',
        );
    }

    return Object.freeze({
        ...summary,
        automaticRetryAllowed: false,
        providerReconciliationComplete: false,
        deliveryAuthorized: false,
    });
}

export function getDeliveryRecoveryCapabilities() {
    return Object.freeze({
        expiredLeaseInspection: true,
        boundedRecoveryBatch: true,
        dispatchHistoryInspection: true,
        uncertainDispatchClassification: true,
        automaticRetryDisabled: true,
        recoveryMutationIntegrated: true,
        expiredDispatchRecoveryIntegrated: true,
        candidateRevalidationIntegrated: true,
        independentCandidateTransactions: true,
        leaseVersionFencingPreserved: true,
        manualReconciliationClassification: true,
        aggregateRecoveryAccounting: true,
        preparedAttemptRecoveryIntegrated: true,
        automaticResendEnabled: false,
        recoveryActivationReady: false,
        providerReconciliationIntegrated: false,
        runtimeVerified: false,
    });
}
