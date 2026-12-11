import {
    performance,
} from 'node:perf_hooks';

import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    normalizeOutboxExecutionOptions,
} from './outbox.policy.js';

function assertService(service) {
    const required = [
        'claim',
        'executeClaimedEvent',
        'recover',
        'stopAccepting',
        'abortActive',
        'getState',
    ];

    if (
        !service ||
        required.some(
            (name) => typeof service[name] !== 'function',
        )
    ) {
        throw new TypeError('Invalid outbox delivery service.');
    }

    return service;
}

function emptyCycle() {
    return Object.freeze({
        skipped: true,
        claimed: 0,
        processed: 0,
        retried: 0,
        failed: 0,
        leaseLost: 0,
        interrupted: 0,
        errors: 0,
    });
}

/**
 * Explicitly started worker.
 *
 * Importing or constructing the worker does not
 * start timers or access the database.
 */
export function createOutboxWorker({
    outboxService,
    options = {},
    onEvent = () => {},
} = {}) {
    const service = assertService(outboxService);

    const execution =
        normalizeOutboxExecutionOptions(options);

    if (typeof onEvent !== 'function') {
        throw new TypeError(
            'Invalid outbox event observer.',
        );
    }

    let running = false;
    let stopping = false;
    let cycleInProgress = false;
    let loopController = null;
    let stopPromise = null;

    function emit(type, details = {}) {
        try {
            const result = onEvent(
                Object.freeze({
                    type,
                    ...details,
                }),
            );

            Promise.resolve(result).catch(() => {});
        } catch {
            // Operational observers must not alter delivery.
        }
    }

    function isReady() {
        const state = service.getState();

        return (
            execution.enabled &&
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
            cycleInProgress ||
            !isReady()
        ) {
            return emptyCycle();
        }

        cycleInProgress = true;

        try {
            const recovery = await service.recover(
                execution.claimBatchSize,
            );

            emit('outbox_recovery_completed', {
                recovered: recovery.recovered,
                retried: recovery.retried,
                failed: recovery.failed,
                exhausted: recovery.exhausted,
            });

            if (stopping || !isReady()) {
                return emptyCycle();
            }

            const state = service.getState();

            const slots = Math.max(
                0,
                execution.concurrency -
                    state.activeCount -
                    state.reservedCount,
            );

            if (slots === 0) {
                return emptyCycle();
            }

            const limit = Math.min(
                slots,
                execution.claimBatchSize,
            );

            const events = await service.claim(limit);

            if (
                !Array.isArray(events) ||
                events.length > limit
            ) {
                throw new Error(
                    'Invalid outbox claim result.',
                );
            }

            const results = await Promise.allSettled(
                events.map(async (event) => {
                    if (stopping) {
                        return {
                            outcome: 'shutdown_pending',
                        };
                    }

                    return service.executeClaimedEvent(event);
                }),
            );

            const summary = {
                skipped: false,
                claimed: events.length,
                processed: 0,
                retried: 0,
                failed: 0,
                leaseLost: 0,
                interrupted: 0,
                errors: 0,
            };

            for (const result of results) {
                if (result.status === 'rejected') {
                    summary.errors++;
                    continue;
                }

                switch (result.value?.outcome) {
                    case 'processed':
                        summary.processed++;
                        break;

                    case 'retry_scheduled':
                        summary.retried++;
                        break;

                    case 'failed':
                        summary.failed++;
                        break;

                    case 'lease_lost':
                        summary.leaseLost++;
                        break;

                    case 'reservation_lost':
                    case 'shutdown_pending':
                        summary.interrupted++;
                        break;

                    default:
                        summary.errors++;
                }
            }

            const completed = Object.freeze(summary);

            emit(
                'outbox_delivery_cycle_completed',
                completed,
            );

            return completed;
        } finally {
            cycleInProgress = false;
        }
    }

    async function runLoop(signal) {
        while (!signal.aborted && !stopping) {
            try {
                await runOnce();
            } catch {
                emit('outbox_delivery_cycle_failed', {
                    failureCode: 'INTERNAL_ERROR',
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
                if (signal.aborted) {
                    break;
                }

                throw error;
            }
        }
    }

    function start() {
        if (!execution.enabled) {
            return getState();
        }

        if (
            running ||
            stopping ||
            cycleInProgress
        ) {
            throw new Error(
                'Outbox worker cannot be started.',
            );
        }

        if (!isReady()) {
            throw new Error(
                'Outbox delivery service is not ready.',
            );
        }

        loopController = new AbortController();
        running = true;

        void runLoop(loopController.signal)
            .catch(() => {
                emit('outbox_worker_failed', {
                    failureCode: 'INTERNAL_ERROR',
                });
            })
            .finally(() => {
                running = false;
            });

        emit('outbox_worker_started');

        return getState();
    }

    function isDrained() {
        const state = service.getState();

        return (
            !running &&
            !cycleInProgress &&
            !state.claimInProgress &&
            !state.recoveryInProgress &&
            state.activeCount === 0 &&
            state.reservedCount === 0
        );
    }

    function stop() {
        if (stopPromise) {
            return stopPromise;
        }

        stopping = true;

        // Defer execution until the shared stop promise
        // has been assigned.
        stopPromise = Promise.resolve().then(async () => {
            const deadline =
                performance.now() +
                execution.shutdownTimeoutMs;

            service.stopAccepting();

            if (loopController) {
                loopController.abort();
            }

            while (!isDrained()) {
                const remaining =
                    deadline - performance.now();

                if (remaining <= 0) {
                    service.abortActive();

                    const state = service.getState();

                    const result = Object.freeze({
                        drained: false,
                        timedOut: true,
                        activeCount: state.activeCount,
                        reservedCount: state.reservedCount,
                        claimInProgress: state.claimInProgress,
                        recoveryInProgress:
                            state.recoveryInProgress,
                    });

                    emit(
                        'outbox_worker_shutdown_timeout',
                        result,
                    );

                    return result;
                }

                await delay(
                    Math.min(25, remaining),
                );
            }

            const result = Object.freeze({
                drained: true,
                timedOut: false,
                activeCount: 0,
                reservedCount: 0,
                claimInProgress: false,
                recoveryInProgress: false,
            });

            emit('outbox_worker_stopped', result);

            return result;
        });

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
            reservedCount: state.reservedCount,
            claimInProgress: state.claimInProgress,
            recoveryInProgress: state.recoveryInProgress,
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
