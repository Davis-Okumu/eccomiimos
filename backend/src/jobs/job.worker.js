import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    normalizeJobExecutionOptions,
} from './job.policy.js';

/**
 * Background worker.
 *
 * Uses one polling loop and bounded claim batches.
 * Each batch settles before another claim begins.
 *
 * Handler execution and lease heartbeats are
 * delegated to the job service.
 */

function assertService(service) {
    const methods = [
        'claim',
        'executeClaimedJob',
        'recoverExpired',
        'stopAccepting',
        'abortActive',
        'getState',
    ];

    if (!service) {
        throw new TypeError(
            'A job service is required.',
        );
    }

    for (const method of methods) {
        if (typeof service[method] !== 'function') {
            throw new TypeError(
                'Incomplete job service interface.',
            );
        }
    }

    return service;
}

export function createJobWorker({
    jobService,
    options = {},
    onEvent = () => {},
}) {
    const service = assertService(jobService);

    const execution =
        normalizeJobExecutionOptions(options);

    if (typeof onEvent !== 'function') {
        throw new TypeError(
            'Invalid worker event callback.',
        );
    }

    let running = false;
    let stopping = false;
    let cycleInProgress = false;
    let controller = null;
    let loopPromise = null;
    let stopPromise = null;

    function emit(event) {
        try {
            const result = onEvent(
                Object.freeze(event),
            );

            Promise.resolve(result).catch(() => {});
        } catch {
            // Event reporting must not interrupt execution.
        }
    }

    function isReady() {
        const state = service.getState();

        return (
            state.enabled &&
            state.accepting &&
            state.registrySealed &&
            state.concurrency === execution.concurrency
        );
    }

    async function runOnce() {
        if (
            !execution.enabled ||
            stopping ||
            cycleInProgress
        ) {
            return Object.freeze({
                claimed: 0,
                completed: 0,
                failed: 0,
                retried: 0,
                leaseLost: 0,
                interrupted: 0,
                errors: 0,
                skipped: true,
            });
        }

        if (!isReady()) {
            throw new Error(
                'Job service is not ready.',
            );
        }

        cycleInProgress = true;

        try {
            const recovery =
                await service.recoverExpired(
                    execution.claimBatchSize,
                );

            if (stopping) {
                return Object.freeze({
                    claimed: 0,
                    skipped: true,
                });
            }

            const state = service.getState();

            const availableSlots =
                execution.concurrency -
                state.activeCount -
                state.reservedCount;

            if (availableSlots <= 0) {
                return Object.freeze({
                    claimed: 0,
                    skipped: true,
                });
            }

            const jobs = await service.claim(
                Math.min(
                    execution.claimBatchSize,
                    availableSlots,
                ),
            );

            if (!Array.isArray(jobs)) {
                throw new TypeError(
                    'Invalid job claim result.',
                );
            }

            if (jobs.length > availableSlots) {
                throw new Error(
                    'Claim exceeds available worker capacity.',
                );
            }

            const results = await Promise.allSettled(
                jobs.map(async (job) => {
                    if (stopping) {
                        return {
                            outcome: 'shutdown_pending',
                        };
                    }

                    return service.executeClaimedJob(
                        job,
                    );
                }),
            );

            const summary = {
                claimed: jobs.length,
                completed: 0,
                failed: 0,
                retried: 0,
                leaseLost: 0,
                interrupted: 0,
                errors: 0,
                skipped: false,
            };

            for (const result of results) {
                if (result.status === 'rejected') {
                    summary.errors++;
                    continue;
                }

                switch (result.value?.outcome) {
                    case 'completed':
                        summary.completed++;
                        break;

                    case 'failed':
                        summary.failed++;
                        break;

                    case 'retry_scheduled':
                        summary.retried++;
                        break;

                    case 'lease_lost':
                        summary.leaseLost++;
                        break;

                    case 'shutdown_pending':
                    case 'already_active':
                        summary.interrupted++;
                        break;

                    default:
                        summary.errors++;
                }
            }

            emit({
                type: 'worker_cycle_completed',
                ...summary,
                recovered:
                    Number(recovery?.recovered ?? 0),
            });

            return Object.freeze(summary);
        } finally {
            cycleInProgress = false;
        }
    }

    async function runLoop(signal) {
        while (!signal.aborted && !stopping) {
            try {
                await runOnce();
            } catch {
                emit({
                    type: 'worker_cycle_failed',
                    code: 'WORKER_CYCLE_FAILED',
                });
            }

            if (signal.aborted || stopping) {
                break;
            }

            try {
                await delay(
                    execution.pollingIntervalMs,
                    undefined,
                    { signal },
                );
            } catch (error) {
                if (!signal.aborted) {
                    throw error;
                }
            }
        }
    }

    function start() {
        if (!execution.enabled) {
            return false;
        }

        if (running || stopping || cycleInProgress) {
            return false;
        }

        if (!isReady()) {
            throw new Error(
                'Job service is not ready.',
            );
        }

        controller = new AbortController();
        running = true;

        loopPromise = runLoop(
            controller.signal,
        )
            .catch(() => {
                emit({
                    type: 'worker_loop_failed',
                    code: 'WORKER_LOOP_FAILED',
                });
            })
            .finally(() => {
                running = false;
            });

        emit({
            type: 'worker_started',
        });

        return true;
    }

    function stop() {
        if (stopPromise) {
            return stopPromise;
        }

        stopping = true;

        service.stopAccepting();

        controller?.abort();

        stopPromise = (async () => {
            const deadline =
                performance.now() +
                execution.shutdownTimeoutMs;

            while (true) {
                const state = service.getState();

                if (
                    !running &&
                    !cycleInProgress &&
                    !state.claimInProgress &&
                    state.activeCount === 0
                ) {
                    emit({
                        type: 'worker_stopped',
                        drained: true,
                    });

                    return Object.freeze({
                        drained: true,
                        timedOut: false,
                        activeCount: 0,
                    });
                }

                const remaining =
                    deadline - performance.now();

                if (remaining <= 0) {
                    service.abortActive();

                    const activeCount =
                        service.getState().activeCount;

                    emit({
                        type: 'worker_shutdown_timeout',
                        code: 'WORKER_SHUTDOWN_TIMEOUT',
                        activeCount,
                    });

                    return Object.freeze({
                        drained: false,
                        timedOut: true,
                        activeCount,
                    });
                }

                await delay(Math.min(25, remaining));
            }
        })();

        return stopPromise;
    }

    function getState() {
        const state = service.getState();

        return Object.freeze({
            enabled: execution.enabled,
            running,
            stopping,
            cycleInProgress,
            activeCount: state.activeCount,
            claimInProgress: state.claimInProgress,
            concurrency: execution.concurrency,
        });
    }

    return Object.freeze({
        start,
        stop,
        runOnce,
        getState,
    });
}
