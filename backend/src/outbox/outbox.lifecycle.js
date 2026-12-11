import {
    performance,
} from 'node:perf_hooks';

import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    config,
} from '../config/env.js';

import {
    OUTBOX_ACTIVATION_POLICY,
} from './outbox.constants.js';

import {
    createOutboxRegistry,
} from './outbox.registry.js';

import {
    createOutboxPublisher,
} from './outbox.publisher.js';

import {
    createOutboxService,
} from './outbox.service.js';

import {
    createOutboxWorker,
} from './outbox.worker.js';

/**
 * Application-owned transactional outbox lifecycle.
 *
 * No business handlers are registered until their
 * corresponding domain contracts are implemented.
 *
 * Delivery is exclusively assigned to the dedicated
 * worker. The legacy scheduled job remains disabled.
 */
export function createOutboxLifecycle({
    onEvent = () => {},
} = {}) {
    if (typeof onEvent !== 'function') {
        throw new TypeError(
            'Invalid outbox lifecycle observer.',
        );
    }

    const settings = config.outbox;

    const registry = createOutboxRegistry();

    registry.seal();

    const publisher = createOutboxPublisher({
        registry,
    });

    const service = createOutboxService({
        registry,
        options: settings.execution,
    });

    const worker = createOutboxWorker({
        outboxService: service,
        options: settings.execution,
        onEvent: emit,
    });

    let state = 'initialized';
    let stopPromise = null;

    function emit(event) {
        try {
            Promise.resolve(
                onEvent(event),
            ).catch(() => {});
        } catch {
            // Observers cannot affect lifecycle operations.
        }
    }

    function start() {
        if (state !== 'initialized') {
            throw new Error(
                'Outbox lifecycle cannot be started.',
            );
        }

        // Explicit fail-closed development gate.
        if (
            settings.publicationEnabled ||
            settings.execution.enabled ||
            OUTBOX_ACTIVATION_POLICY.publicationReady ||
            OUTBOX_ACTIVATION_POLICY.deliveryReady ||
            OUTBOX_ACTIVATION_POLICY.administrativeReplayReady ||
            OUTBOX_ACTIVATION_POLICY.automaticDisposalEnabled
        ) {
            throw new Error(
                'Outbox activation is not authorized.',
            );
        }

        publisher.stopAccepting();

        state = 'disabled';

        emit(Object.freeze({
            type: 'outbox_lifecycle_disabled',
            publicationEnabled: false,
            deliveryEnabled: false,
            registeredHandlers: registry.list().length,
            scheduledJobDelivery: false,
        }));

        return getState();
    }

    async function waitForPublications(deadline) {
        while (
            publisher.getState().activePublications > 0
        ) {
            const remaining =
                deadline - performance.now();

            if (remaining <= 0) {
                return false;
            }

            await delay(Math.min(25, remaining));
        }

        return true;
    }

    function stop() {
        if (stopPromise) {
            return stopPromise;
        }

        state = 'stopping';

        stopPromise = Promise.resolve().then(async () => {
            const deadline =
                performance.now() +
                Math.min(
                    settings.execution.shutdownTimeoutMs,
                    settings.applicationShutdownTimeoutMs,
                );

            publisher.stopAccepting();

            const outcomes = await Promise.allSettled([
                worker.stop(),
                waitForPublications(deadline),
            ]);

            const workerOutcome = outcomes[0];
            const publicationOutcome = outcomes[1];

            const delivery = service.getState();

            const publication =
                publisher.getState();

            const drained = (
                workerOutcome.status === 'fulfilled' &&
                workerOutcome.value.drained === true &&
                workerOutcome.value.timedOut === false &&
                publicationOutcome.status === 'fulfilled' &&
                publicationOutcome.value === true &&
                publication.activePublications === 0 &&
                delivery.activeCount === 0 &&
                delivery.reservedCount === 0 &&
                delivery.claimInProgress === false &&
                delivery.recoveryInProgress === false
            );

            if (!drained) {
                service.abortActive();
            }

            state = drained
                ? 'stopped'
                : 'shutdown_incomplete';

            const result = Object.freeze({
                drained,
                timedOut:
                    performance.now() >= deadline ||
                    (
                        workerOutcome.status === 'fulfilled' &&
                        workerOutcome.value.timedOut === true
                    ),
                activePublications:
                    publication.activePublications,
                activeDeliveries:
                    delivery.activeCount,
                reservedDeliveries:
                    delivery.reservedCount,
                claimInProgress:
                    delivery.claimInProgress,
                recoveryInProgress:
                    delivery.recoveryInProgress,
            });

            emit(Object.freeze({
                type: drained
                    ? 'outbox_lifecycle_stopped'
                    : 'outbox_lifecycle_shutdown_incomplete',
                ...result,
            }));

            return result;
        });

        return stopPromise;
    }

    function getState() {
        return Object.freeze({
            state,

            publicationEnabled:
                settings.publicationEnabled,

            deliveryEnabled:
                settings.execution.enabled,

            registrySealed:
                registry.isSealed(),

            registeredHandlers:
                registry.list().length,

            scheduledJobDelivery: false,

            administrativeReplayEnabled: false,

            automaticDisposalEnabled: false,

            publisher: publisher.getState(),

            service: service.getState(),

            worker: worker.getState(),
        });
    }

    return Object.freeze({
        start,
        stop,
        getState,
    });
}
