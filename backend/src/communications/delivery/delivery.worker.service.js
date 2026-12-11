import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    DELIVERY_LIMITS,
} from './delivery.constants.js';

import {
    normalizeDeliveryClaimOptions,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

const WORKER_ACTIVATION = Object.freeze({
    enabled: false,
    concreteAdaptersConnected: false,
    providerTimeoutVerified: false,
    runtimeVerified: false,
});

function normalizeConcurrency(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > DELIVERY_LIMITS.maximumConcurrency
    ) {
        throw new TypeError(
            'Invalid delivery worker concurrency.',
        );
    }

    return value;
}

function normalizePollInterval(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1000 ||
        value > 60000
    ) {
        throw new TypeError(
            'Invalid delivery worker poll interval.',
        );
    }

    return value;
}

function normalizeAdapters(adapters) {
    if (!adapters || typeof adapters !== 'object') {
        throw new TypeError(
            'Delivery worker adapters are required.',
        );
    }

    const {
        claimBatch,
        processClaim,
        releaseUnstartedClaim,
        getClaimIdentity,
        reportFailure,
    } = adapters;

    for (const adapter of [
        claimBatch,
        processClaim,
        releaseUnstartedClaim,
        getClaimIdentity,
        reportFailure,
    ]) {
        if (typeof adapter !== 'function') {
            throw new TypeError(
                'Invalid delivery worker adapter.',
            );
        }
    }

    return Object.freeze({
        claimBatch,
        processClaim,
        releaseUnstartedClaim,
        getClaimIdentity,
        reportFailure,
    });
}

function assertWorkerActivation() {
    assertDeliveryActivationAllowed();

    if (
        !WORKER_ACTIVATION.enabled ||
        !WORKER_ACTIVATION.concreteAdaptersConnected ||
        !WORKER_ACTIVATION.providerTimeoutVerified ||
        !WORKER_ACTIVATION.runtimeVerified
    ) {
        throw new Error(
            'Delivery worker activation is locked.',
        );
    }
}

export function createDeliveryWorker({
    workerId,
    batchSize = DELIVERY_LIMITS.defaultClaimBatchSize,
    leaseSeconds = DELIVERY_LIMITS.defaultLeaseSeconds,
    concurrency = DELIVERY_LIMITS.defaultConcurrency,
    pollIntervalMs = 5000,
    adapters = null,
}) {
    const options = normalizeDeliveryClaimOptions({
        workerId,
        batchSize,
        leaseSeconds,
    });

    normalizeConcurrency(concurrency);
    normalizePollInterval(pollIntervalMs);

    const trusted = adapters === null
        ? null
        : normalizeAdapters(adapters);

    const inFlight = new Set();
    const activeIdentities = new Set();

    let state = 'stopped';
    let controller = null;
    let loopPromise = null;
    let shutdownPromise = null;

    let completedCount = 0;
    let failedCount = 0;
    let releasedCount = 0;
    let pollFailureCount = 0;
    let reportingFailureCount = 0;

    async function reportFailure(stage) {
        try {
            await trusted.reportFailure(
                Object.freeze({
                    workerId: options.workerId,
                    stage,
                }),
            );
        } catch {
            reportingFailureCount++;
        }
    }

    function validateClaims(claims, maximum) {
        if (
            !Array.isArray(claims) ||
            claims.length > maximum
        ) {
            throw new Error(
                'Invalid delivery claim batch.',
            );
        }

        const identities = new Set();

        return claims.map((claim) => {
            const identity =
                trusted.getClaimIdentity(claim);

            if (
                typeof identity !== 'string' ||
                identity.length === 0 ||
                identity.length > 512 ||
                identities.has(identity) ||
                activeIdentities.has(identity)
            ) {
                throw new Error(
                    'Invalid or duplicate delivery claim.',
                );
            }

            identities.add(identity);

            return Object.freeze({
                claim,
                identity,
            });
        });
    }

    async function releaseUnstarted(entry) {
        try {
            await trusted.releaseUnstartedClaim(
                entry.claim,
            );

            releasedCount++;
        } catch {
            failedCount++;
            await reportFailure('release_unstarted');
        }
    }

    function startClaim(entry) {
        if (activeIdentities.has(entry.identity)) {
            throw new Error(
                'Delivery claim is already active.',
            );
        }

        activeIdentities.add(entry.identity);

        const task = Promise.resolve()
            .then(async () => {
                /*
                 * Started dispatches are deliberately not
                 * aborted during normal worker shutdown.
                 *
                 * Provider timeouts and uncertain outcomes
                 * belong to the trusted processing adapter.
                 */
                await trusted.processClaim(entry.claim);

                completedCount++;
            })
            .catch(async () => {
                failedCount++;

                /*
                 * Never requeue automatically here.
                 * The processing adapter must persist
                 * the correct fenced delivery outcome.
                 */
                await reportFailure('process_claim');
            })
            .finally(() => {
                activeIdentities.delete(entry.identity);
                inFlight.delete(task);
            });

        inFlight.add(task);

        return task;
    }

    async function processBatch(signal) {
        const maximum = Math.min(
            options.batchSize,
            concurrency,
        );

        const claims = await trusted.claimBatch(
            Object.freeze({
                workerId: options.workerId,
                batchSize: maximum,
                leaseSeconds: options.leaseSeconds,
            }),
        );

        const entries = validateClaims(
            claims,
            maximum,
        );

        const tasks = [];

        for (const entry of entries) {
            if (signal.aborted) {
                await releaseUnstarted(entry);
                continue;
            }

            tasks.push(startClaim(entry));
        }

        await Promise.allSettled(tasks);
    }

    async function runLoop(signal) {
        while (!signal.aborted) {
            try {
                assertWorkerActivation();

                await processBatch(signal);
            } catch {
                pollFailureCount++;

                await reportFailure('poll');

                /*
                 * Fail closed on an unexpected claim or
                 * polling error. Do not continue claiming
                 * while previous ownership is uncertain.
                 */
                throw new Error(
                    'Delivery worker polling failed.',
                );
            }

            if (signal.aborted) {
                break;
            }

            try {
                await delay(
                    pollIntervalMs,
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

    async function start() {
        assertWorkerActivation();

        if (!trusted) {
            throw new Error(
                'Concrete delivery adapters are unavailable.',
            );
        }

        if (state === 'running') {
            return Object.freeze({
                started: false,
                alreadyRunning: true,
            });
        }

        if (
            state !== 'stopped' ||
            shutdownPromise !== null ||
            inFlight.size !== 0
        ) {
            throw new Error(
                'Delivery worker cannot start in its current state.',
            );
        }

        controller = new AbortController();

        const signal = controller.signal;

        state = 'running';

        loopPromise = runLoop(signal)
            .catch(async () => {
                state = 'failed';
                await reportFailure('worker_loop');
            })
            .finally(() => {
                if (state === 'running') {
                    state = 'stopped';
                }
            });

        return Object.freeze({
            started: true,
            alreadyRunning: false,
        });
    }

    async function stop() {
        if (shutdownPromise) {
            return shutdownPromise;
        }

        if (
            state === 'stopped' &&
            inFlight.size === 0
        ) {
            return Object.freeze({
                stopped: true,
                activeTasks: 0,
            });
        }

        state = 'stopping';

        controller?.abort();

        shutdownPromise = Promise.resolve()
            .then(async () => {
                if (loopPromise) {
                    await loopPromise;
                }

                await Promise.allSettled(
                    Array.from(inFlight),
                );

                if (
                    inFlight.size !== 0 ||
                    activeIdentities.size !== 0
                ) {
                    state = 'failed';

                    throw new Error(
                        'Delivery worker did not drain completely.',
                    );
                }

                controller = null;
                loopPromise = null;
                state = 'stopped';

                return Object.freeze({
                    stopped: true,
                    activeTasks: 0,
                });
            })
            .finally(() => {
                shutdownPromise = null;
            });

        return shutdownPromise;
    }

    function inspect() {
        return Object.freeze({
            workerId: options.workerId,
            state,
            concurrency,
            batchSize: options.batchSize,
            leaseSeconds: options.leaseSeconds,
            pollIntervalMs,
            activeTasks: inFlight.size,
            completedCount,
            failedCount,
            releasedCount,
            pollFailureCount,
            reportingFailureCount,
            adaptersConfigured: trusted !== null,
            activationAllowed: false,
        });
    }

    return Object.freeze({
        start,
        stop,
        inspect,
    });
}

export function getDeliveryWorkerCapabilities() {
    return Object.freeze({
        boundedWorkerConfiguration: true,
        concurrencyConfiguration: true,
        pollingConfiguration: true,
        shutdownInterfacePrepared: true,
        activeTaskTrackingPrepared: true,
        workerClaimLoopIntegrated: true,
        nonOverlappingPolling: true,
        boundedBatchConcurrency: true,
        duplicateClaimDetection: true,
        cancellationAwarePolling: true,
        gracefulTaskDrain: true,
        concurrentShutdownProtection: true,
        unstartedClaimReleasePrepared: true,
        sanitizedFailureReporting: true,
        automaticFailureRequeue: false,
        concreteAdaptersConnected: false,
        providerTimeoutIntegrated: false,
        eligibilityEnforcementIntegrated: false,
        workerActivationReady: false,
        runtimeVerified: false,
        deliveryAuthorized: false,
    });
}
