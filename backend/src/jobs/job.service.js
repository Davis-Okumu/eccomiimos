import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    JOB_STATUS,
    JOB_FAILURE_CODE,
} from './job.constants.js';

import {
    assertJobType,
    assertWorkerId,
    assertLeaseToken,
    normalizeJobDatabaseId,
    normalizeJobPayload,
    normalizeJobEnqueueInput,
    normalizeJobExecutionOptions,
    normalizeJobClaimBatchSize,
} from './job.policy.js';

import {
    enqueueJob,
    claimAvailableJobs,
    renewJobLease,
    completeJob,
    failJob,
    recoverExpiredJobLeases,
    cancelPendingJob,
    findJobByPublicId,
    findJobByKey,
    listJobAttempts,
} from './job.repository.js';

/**
 * Background job application service.
 *
 * No timers or database operations occur at import.
 *
 * Execution is at least once, not exactly once.
 * Handlers must implement durable idempotency.
 */

function assertRegistry(registry) {
    if (
        !registry ||
        typeof registry.get !== 'function' ||
        typeof registry.requireHandler !== 'function' ||
        typeof registry.isSealed !== 'function'
    ) {
        throw new TypeError(
            'A valid job registry is required.',
        );
    }

    return registry;
}

function assertSealedRegistry(registry) {
    if (!registry.isSealed()) {
        throw new Error(
            'Job registry must be sealed before execution.',
        );
    }
}

function getOwnership(job, workerId) {
    if (
        !job ||
        job.status !== JOB_STATUS.RUNNING
    ) {
        throw new TypeError(
            'A claimed running job is required.',
        );
    }

    if (job.workerId !== workerId) {
        throw new Error(
            'Job worker ownership mismatch.',
        );
    }

    return Object.freeze({
        jobId: normalizeJobDatabaseId(job.id),
        workerId: assertWorkerId(workerId),
        leaseToken: assertLeaseToken(job.leaseToken),
    });
}

async function validateHandlerPayload(
    handler,
    payload,
) {
    const normalized =
        normalizeJobPayload(payload);

    const accepted =
        await handler.validatePayload(normalized);

    if (accepted !== true) {
        throw new TypeError(
            'Job payload validation failed.',
        );
    }

    return normalized;
}

function executionResult(
    job,
    outcome,
    extra = {},
) {
    return Object.freeze({
        publicId: job.publicId,
        jobType: job.jobType,
        outcome,
        ...extra,
    });
}

/**
 * Internal lease tokens and worker identifiers
 * are deliberately excluded from inspection results.
 */
function projectJob(job) {
    if (!job) {
        return null;
    }

    return Object.freeze({
        publicId: job.publicId,
        jobKey: job.jobKey,
        jobType: job.jobType,
        status: job.status,
        priority: job.priority,
        attemptCount: job.attemptCount,
        maxAttempts: job.maxAttempts,
        availableAt: job.availableAt,
        claimedAt: job.claimedAt,
        completedAt: job.completedAt,
        failureCode: job.failureCode,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
    });
}

export function createJobService({
    registry,
    workerId,
    options = {},
}) {
    const handlers = assertRegistry(registry);

    const worker = assertWorkerId(workerId);

    const execution =
        normalizeJobExecutionOptions(options);

    const active = new Map();

    let accepting = true;

    let claimInProgress = false;

    // Claimed jobs consume capacity before execution starts.
    const reservedClaims = new Map();

    function reconcileReservations() {
        const now = performance.now();

        for (const [id, reservation] of reservedClaims) {
            if (reservation.deadline <= now) {
                reservedClaims.delete(id);
            }
        }
    }

    async function submit(input, connection) {
        if (!accepting) {
            throw new Error(
                'Job service is shutting down.',
            );
        }

        const job = normalizeJobEnqueueInput(input);

        const handler = handlers.requireHandler(
            job.jobType,
        );

        const payload = await validateHandlerPayload(
            handler,
            job.payload,
        );

        const result = await enqueueJob(
            {
                jobKey: job.jobKey,
                jobType: job.jobType,
                payload,
                priority: job.priority,
                maxAttempts: job.maxAttempts,
                availableAt: job.availableAt,
            },
            connection,
        );

        return Object.freeze({
            created: result.created,
            job: projectJob(result.job),
        });
    }

    async function claim(batchSize) {
        assertSealedRegistry(handlers);

        if (
            !execution.enabled ||
            !accepting ||
            claimInProgress
        ) {
            return Object.freeze([]);
        }

        reconcileReservations();

        const availableSlots =
            execution.concurrency -
            active.size -
            reservedClaims.size;

        if (availableSlots <= 0) {
            return Object.freeze([]);
        }

        const requested =
            normalizeJobClaimBatchSize(
                batchSize ??
                    execution.claimBatchSize,
            );

        claimInProgress = true;

        const reservationDeadline =
            performance.now() +
            execution.leaseDurationMs;

        try {
            const claimed = await claimAvailableJobs({
                workerId: worker,
                batchSize: Math.min(
                    requested,
                    availableSlots,
                ),
                options: execution,
            });

            if (!accepting) {
                // Unstarted leases remain recoverable.
                return Object.freeze([]);
            }

            if (
                !Array.isArray(claimed) ||
                claimed.length > availableSlots
            ) {
                throw new Error(
                    'Invalid repository claim result.',
                );
            }

            const incoming = new Map();

            for (const job of claimed) {
                const ownership = getOwnership(
                    job,
                    worker,
                );

                if (
                    active.has(ownership.jobId) ||
                    reservedClaims.has(ownership.jobId) ||
                    incoming.has(ownership.jobId)
                ) {
                    throw new Error(
                        'Duplicate local job claim.',
                    );
                }

                incoming.set(
                    ownership.jobId,
                    job,
                );
            }

            for (const [id, job] of incoming) {
                reservedClaims.set(
                    id,
                    Object.freeze({
                        job,
                        deadline: reservationDeadline,
                    }),
                );
            }

            return claimed;
        } finally {
            claimInProgress = false;
        }
    }

    async function recordFailure(
        job,
        ownership,
        failureCode,
        retryable,
    ) {
        const result = await failJob({
            ...ownership,
            failureCode,
            retryable,
            options: execution,
        });

        if (!result.applied) {
            return executionResult(
                job,
                'lease_lost',
            );
        }

        return executionResult(
            job,
            result.retryScheduled
                ? 'retry_scheduled'
                : 'failed',
            {
                failureCode,
                retryScheduled:
                    result.retryScheduled,
            },
        );
    }

    async function executeClaimedJob(
        job,
        { signal } = {},
    ) {
        assertSealedRegistry(handlers);

        if (!execution.enabled) {
            throw new Error(
                'Background execution is disabled.',
            );
        }

        const ownership = getOwnership(
            job,
            worker,
        );

        if (!accepting) {
            reservedClaims.delete(ownership.jobId);

            return executionResult(
                job,
                'shutdown_pending',
            );
        }

        reconcileReservations();

        const reservation = reservedClaims.get(
            ownership.jobId,
        );

        if (
            !reservation ||
            reservation.job !== job ||
            reservation.job.leaseToken !== ownership.leaseToken
        ) {
            throw new Error(
                'Job execution requires a valid local claim.',
            );
        }

        // Transfer the reservation into active execution.
        reservedClaims.delete(ownership.jobId);

        if (!accepting) {
            return executionResult(
                job,
                'shutdown_pending',
            );
        }

        if (active.has(ownership.jobId)) {
            return executionResult(
                job,
                'already_active',
            );
        }

        if (active.size >= execution.concurrency) {
            throw new Error(
                'Worker concurrency limit reached.',
            );
        }

        const controller = new AbortController();

        const heartbeatController =
            new AbortController();

        let leaseLost = false;

        let heartbeat = null;

        const abortExecution = () => {
            controller.abort();
        };

        active.set(
            ownership.jobId,
            controller,
        );

        try {
            if (signal?.aborted) {
                controller.abort();
            } else {
                signal?.addEventListener(
                    'abort',
                    abortExecution,
                    { once: true },
                );
            }

            if (controller.signal.aborted) {
                return executionResult(
                    job,
                    'shutdown_pending',
                );
            }

            const renewed = await renewJobLease(
                ownership,
                execution,
            );

            if (!renewed) {
                return executionResult(
                    job,
                    'lease_lost',
                );
            }

            heartbeat = (async () => {
                while (
                    !heartbeatController.signal.aborted
                ) {
                    try {
                        await delay(
                            execution.heartbeatIntervalMs,
                            undefined,
                            {
                                signal:
                                    heartbeatController.signal,
                            },
                        );
                    } catch {
                        if (
                            heartbeatController.signal.aborted
                        ) {
                            return;
                        }

                        leaseLost = true;
                        controller.abort();
                        return;
                    }

                    if (
                        heartbeatController.signal.aborted
                    ) {
                        return;
                    }

                    try {
                        const accepted =
                            await renewJobLease(
                                ownership,
                                execution,
                            );

                        if (!accepted) {
                            leaseLost = true;
                            controller.abort();
                            return;
                        }
                    } catch {
                        leaseLost = true;
                        controller.abort();
                        return;
                    }
                }
            })();

            let handler;

            try {
                handler = handlers.get(
                    assertJobType(job.jobType),
                );
            } catch {
                handler = null;
            }

            let failureCode = null;
            let retryable = true;
            let payload;

            if (job.payloadValid !== true) {
                failureCode =
                    JOB_FAILURE_CODE.INVALID_PAYLOAD;

                retryable = false;
            } else if (!handler) {
                failureCode =
                    JOB_FAILURE_CODE.HANDLER_NOT_REGISTERED;

                retryable = false;
            } else {
                try {
                    payload =
                        await validateHandlerPayload(
                            handler,
                            job.payload,
                        );
                } catch {
                    failureCode =
                        JOB_FAILURE_CODE.INVALID_PAYLOAD;

                    retryable = false;
                }
            }

            if (
                !failureCode &&
                !controller.signal.aborted
            ) {
                try {
                    await handler.execute(
                        Object.freeze({
                            publicId: job.publicId,
                            jobKey: job.jobKey,
                            jobType: job.jobType,
                            payload,
                            attemptNumber:
                                job.attemptCount,
                            maxAttempts:
                                job.maxAttempts,
                            signal:
                                controller.signal,
                        }),
                    );
                } catch {
                    failureCode =
                        JOB_FAILURE_CODE.HANDLER_FAILED;
                }
            }

            heartbeatController.abort();

            await heartbeat;

            if (leaseLost) {
                return executionResult(
                    job,
                    'lease_lost',
                );
            }

            if (controller.signal.aborted) {
                return executionResult(
                    job,
                    'shutdown_pending',
                );
            }

            if (failureCode) {
                return await recordFailure(
                    job,
                    ownership,
                    failureCode,
                    retryable,
                );
            }

            const completed = await completeJob(
                ownership,
            );

            return executionResult(
                job,
                completed
                    ? 'completed'
                    : 'lease_lost',
            );
        } finally {
            heartbeatController.abort();

            if (heartbeat) {
                await heartbeat;
            }

            signal?.removeEventListener(
                'abort',
                abortExecution,
            );

            active.delete(ownership.jobId);
        }
    }

    async function recoverExpired(batchSize) {
        if (!execution.enabled || !accepting) {
            return Object.freeze({
                recovered: 0,
                retried: 0,
                deadLettered: 0,
            });
        }

        return recoverExpiredJobLeases({
            batchSize,
            options: execution,
        });
    }

    async function inspectByPublicId(publicId) {
        return projectJob(
            await findJobByPublicId(publicId),
        );
    }

    async function inspectByKey(jobKey) {
        return projectJob(
            await findJobByKey(jobKey),
        );
    }

    async function inspectAttempts(publicId) {
        const job = await findJobByPublicId(
            publicId,
        );

        if (!job) {
            return null;
        }

        const attempts = await listJobAttempts(
            job.id,
        );

        return Object.freeze(
            attempts.map((attempt) =>
                Object.freeze({
                    publicId: attempt.public_id,
                    attemptNumber:
                        Number(attempt.attempt_number),
                    startedAt: attempt.started_at,
                    completedAt:
                        attempt.completed_at,
                    status: attempt.status,
                    failureCode:
                        attempt.failure_code,
                    durationMs:
                        attempt.duration_ms === null
                            ? null
                            : Number(attempt.duration_ms),
                }),
            ),
        );
    }

    async function cancel(publicId) {
        const job = await findJobByPublicId(
            publicId,
        );

        if (!job) {
            return false;
        }

        return cancelPendingJob(job.id);
    }

    function stopAccepting() {
        accepting = false;
        reservedClaims.clear();
    }

    function abortActive() {
        accepting = false;
        reservedClaims.clear();

        for (const controller of active.values()) {
            controller.abort();
        }
    }

    function getState() {
        reconcileReservations();

        return Object.freeze({
            enabled: execution.enabled,
            accepting,
            activeCount: active.size,
            reservedCount: reservedClaims.size,
            claimInProgress,
            concurrency: execution.concurrency,
            registrySealed: handlers.isSealed(),
        });
    }

    return Object.freeze({
        submit,
        claim,
        executeClaimedJob,
        recoverExpired,
        inspectByPublicId,
        inspectByKey,
        inspectAttempts,
        cancel,
        stopAccepting,
        abortActive,
        getState,
    });
}
