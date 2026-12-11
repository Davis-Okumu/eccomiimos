import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    readCommunicationBackgroundConfig,
    runCommunicationBackgroundCycle,
} from './communications-background.policy.js';

import {
    assertCommunicationExecutionReady,
} from './communications-runtime.policy.js';

export function createCommunicationBackgroundLifecycle({
    environment = process.env,
    assertReady = assertCommunicationExecutionReady,
    createRuntime = async () => {
        const module = await import(
            './communications-runtime.composition.js'
        );

        return module.createConfiguredCommunicationRuntime();
    },
    onEvent = () => {},
} = {}) {
    if (
        typeof assertReady !== 'function' ||
        typeof createRuntime !== 'function' ||
        typeof onEvent !== 'function'
    ) {
        throw new TypeError(
            'Invalid communication lifecycle dependencies.',
        );
    }

    const options =
        readCommunicationBackgroundConfig(environment);

    let phase = 'initialized';
    let runtime = null;
    let controller = null;
    let task = null;
    let shutdown = null;
    let cycleInProgress = false;
    let completedCycles = 0;
    let failedCycles = 0;

    function emit(event) {
        try {
            Promise.resolve(
                onEvent(Object.freeze(event)),
            ).catch(() => {});
        } catch {
            // Reporting must not interrupt lifecycle cleanup.
        }
    }

    function getState() {
        return Object.freeze({
            enabled: options.enabled,
            phase,
            intervalMs: options.intervalMs,
            runtimeInitialized: runtime !== null,
            cycleInProgress,
            completedCycles,
            failedCycles,

            drained:
                !cycleInProgress &&
                (
                    phase === 'initialized' ||
                    phase === 'disabled' ||
                    phase === 'stopped'
                ),
        });
    }

    async function loop(signal) {
        runtime = await createRuntime();

        if (
            typeof runtime?.runRecoveryPass !== 'function' ||
            typeof runtime?.runQueuePass !== 'function' ||
            typeof runtime?.runDeliveryPass !== 'function' ||
            typeof runtime?.stopAccepting !== 'function'
        ) {
            throw new Error(
                'Incomplete communication execution runtime.',
            );
        }

        while (!signal.aborted) {
            assertReady();

            cycleInProgress = true;

            try {
                await runCommunicationBackgroundCycle({
                    runtime,
                    options,
                    signal,
                    emit,
                });

                completedCycles++;

            } catch {
                failedCycles++;

                emit({
                    type: 'communication_background_failed',
                    failureCode: 'COMMUNICATION_CYCLE_FAILED',
                });

                /*
                 * Stop on unexpected operational faults.
                 * Never continue claiming messages after
                 * uncertain ownership or persistence failure.
                 */
                throw new Error(
                    'Communication background cycle failed.',
                );

            } finally {
                cycleInProgress = false;
            }

            if (signal.aborted) {
                break;
            }

            try {
                await delay(
                    options.intervalMs,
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
        if (phase !== 'initialized') {
            throw new Error(
                'Invalid communication lifecycle transition.',
            );
        }

        if (!options.enabled) {
            phase = 'disabled';

            emit({
                type: 'communication_background_disabled',
            });

            return getState();
        }

        // Environment settings alone cannot bypass
        // the deliberate source-level deployment safeguard.
        assertReady();

        controller = new AbortController();

        phase = 'running';

        task = loop(controller.signal)
            .catch(() => {
                if (phase !== 'stopping') {
                    phase = 'failed';
                }

                emit({
                    type: 'communication_background_stopped_on_error',
                });
            });

        return getState();
    }

    function requestShutdown() {
        if (
            phase !== 'disabled' &&
            phase !== 'stopped'
        ) {
            phase = 'stopping';
        }

        controller?.abort();

        return getState();
    }

    function stop() {
        if (shutdown) {
            return shutdown;
        }

        requestShutdown();

        shutdown = Promise.resolve()
            .then(async () => {
                if (task) {
                    await task;
                }

                if (runtime) {
                    await runtime.stopAccepting();
                }

                if (cycleInProgress) {
                    throw new Error(
                        'Communication runtime did not drain.',
                    );
                }

                controller = null;
                task = null;
                phase = 'stopped';

                return true;
            })
            .catch(() => {
                phase = 'failed';

                emit({
                    type: 'communication_background_shutdown_failed',
                });

                return false;
            });

        return shutdown;
    }

    return Object.freeze({
        start,
        stop,
        requestShutdown,
        getState,
    });
}