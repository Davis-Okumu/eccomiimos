import {
    performance,
} from 'node:perf_hooks';

import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    OUTBOX_STATUS,
    OUTBOX_FAILURE_CODE,
} from './outbox.constants.js';

import {
    assertOutboxPublicId,
    assertOutboxEventType,
    assertOutboxAggregateType,
    assertOutboxAggregateId,
    normalizeOutboxOwnership,
    normalizeOutboxExecutionOptions,
    normalizeOutboxClaimBatchSize,
    normalizeOutboxAttemptCount,
} from './outbox.policy.js';

import {
    claimOutboxEvents,
    renewOutboxLease,
    completeOutboxEvent,
    failOutboxEvent,
    recoverExpiredOutboxLeases,
    reconcileExhaustedOutboxEvents,
} from './outbox.repository.js';

function assertRegistry(registry) {
    const required = [
        'get',
        'validateEvent',
        'isSealed',
    ];

    if (
        !registry ||
        required.some(
            (name) => typeof registry[name] !== 'function',
        )
    ) {
        throw new TypeError('Invalid outbox registry.');
    }

    return registry;
}

function assertAbortSignal(signal) {
    if (
        signal !== undefined &&
        !(signal instanceof AbortSignal)
    ) {
        throw new TypeError('Invalid cancellation signal.');
    }
}

function getOwnership(event) {
    if (
        !event ||
        event.status !== OUTBOX_STATUS.PROCESSING
    ) {
        throw new TypeError(
            'Expected a claimed outbox event.',
        );
    }

    return normalizeOutboxOwnership({
        eventId: event.id,
        leaseToken: event.leaseToken,
    });
}

function createOutcome(event, outcome, failureCode = null) {
    return Object.freeze({
        publicId: assertOutboxPublicId(event.publicId),
        outcome,
        failureCode,
    });
}

/**
 * One delivery service owns a bounded set of local
 * reservations and active event executions.
 *
 * Database leases remain authoritative.
 */
export function createOutboxService({
    registry,
    options = {},
} = {}) {
    const eventRegistry = assertRegistry(registry);

    const execution =
        normalizeOutboxExecutionOptions(options);

    const reservations = new Map();
    const active = new Map();

    let accepting = true;
    let claimInProgress = false;
    let recoveryInProgress = false;

    function assertSealedRegistry() {
        if (!eventRegistry.isSealed()) {
            throw new Error(
                'Outbox registry must be sealed.',
            );
        }
    }

    function pruneReservations() {
        const now = performance.now();

        for (const [id, reservation] of reservations) {
            if (reservation.deadline <= now) {
                reservations.delete(id);
            }
        }
    }

    function availableSlots() {
        pruneReservations();

        return Math.max(
            0,
            execution.concurrency -
                active.size -
                reservations.size,
        );
    }

    async function claim(batchSize) {
        if (
            !execution.enabled ||
            !accepting ||
            claimInProgress
        ) {
            return Object.freeze([]);
        }

        assertSealedRegistry();

        const limit = Math.min(
            normalizeOutboxClaimBatchSize(batchSize),
            availableSlots(),
        );

        if (limit === 0) {
            return Object.freeze([]);
        }

        claimInProgress = true;

        // Conservative local reservation deadline.
        // Actual ownership is checked against MySQL.
        const deadline =
            performance.now() + execution.leaseDurationMs;

        try {
            const events = await claimOutboxEvents({
                batchSize: limit,
                options: execution,
            });

            pruneReservations();

            if (
                !accepting ||
                performance.now() >= deadline
            ) {
                // Database leases will be recovered later.
                return Object.freeze([]);
            }

            if (
                !Array.isArray(events) ||
                events.length > limit ||
                events.length > availableSlots()
            ) {
                throw new Error(
                    'Outbox claim capacity exceeded.',
                );
            }

            const incoming = new Map();

            for (const event of events) {
                const ownership = getOwnership(event);

                assertOutboxPublicId(event.publicId);

                if (
                    active.has(ownership.eventId) ||
                    reservations.has(ownership.eventId) ||
                    incoming.has(ownership.eventId)
                ) {
                    throw new Error(
                        'Duplicate outbox claim detected.',
                    );
                }

                incoming.set(
                    ownership.eventId,
                    Object.freeze({
                        event,
                        leaseToken: ownership.leaseToken,
                        deadline,
                    }),
                );
            }

            for (const [id, reservation] of incoming) {
                reservations.set(id, reservation);
            }

            return Object.freeze([...events]);
        } finally {
            claimInProgress = false;
        }
    }

    async function recordFailure(
        event,
        ownership,
        failureCode,
        retryable,
    ) {
        const result = await failOutboxEvent({
            ...ownership,
            failureCode,
            retryable,
            options: execution,
        });

        if (!result.applied) {
            return createOutcome(event, 'lease_lost');
        }

        return createOutcome(
            event,
            result.retryScheduled
                ? 'retry_scheduled'
                : 'failed',
            failureCode,
        );
    }

    async function executeClaimedEvent(
        event,
        { signal } = {},
    ) {
        assertAbortSignal(signal);

        const ownership = getOwnership(event);

        if (!execution.enabled || !accepting) {
            return createOutcome(
                event,
                'shutdown_pending',
            );
        }

        assertSealedRegistry();

        pruneReservations();

        const reservation =
            reservations.get(ownership.eventId);

        if (
            !reservation ||
            reservation.event !== event ||
            reservation.leaseToken !== ownership.leaseToken
        ) {
            return createOutcome(
                event,
                'reservation_lost',
            );
        }

        if (
            active.has(ownership.eventId) ||
            active.size >= execution.concurrency
        ) {
            throw new Error(
                'Outbox execution capacity exceeded.',
            );
        }

        const controller = new AbortController();
        const heartbeatController = new AbortController();

        let heartbeatPromise = null;
        let leaseLost = false;

        function abortExecution() {
            controller.abort();
        }

        function loseLease() {
            leaseLost = true;
            controller.abort();
        }

        async function runHeartbeat() {
            while (!heartbeatController.signal.aborted) {
                try {
                    await delay(
                        execution.heartbeatIntervalMs,
                        undefined,
                        {
                            signal: heartbeatController.signal,
                        },
                    );
                } catch {
                    if (heartbeatController.signal.aborted) {
                        return;
                    }

                    loseLease();
                    return;
                }

                if (heartbeatController.signal.aborted) {
                    return;
                }

                try {
                    const renewed = await renewOutboxLease(
                        ownership,
                        execution,
                    );

                    if (!renewed) {
                        loseLease();
                        return;
                    }
                } catch {
                    loseLease();
                    return;
                }
            }
        }

        async function stopHeartbeat() {
            heartbeatController.abort();

            if (heartbeatPromise) {
                await heartbeatPromise;
            }
        }

        // No asynchronous operation between reservation
        // removal and registration as an active execution.
        reservations.delete(ownership.eventId);

        active.set(
            ownership.eventId,
            Object.freeze({
                controller,
                heartbeatController,
            }),
        );

        try {
            if (signal) {
                signal.addEventListener(
                    'abort',
                    abortExecution,
                    { once: true },
                );

                if (signal.aborted) {
                    abortExecution();
                }
            }

            if (controller.signal.aborted) {
                return createOutcome(
                    event,
                    'shutdown_pending',
                );
            }

            const renewed = await renewOutboxLease(
                ownership,
                execution,
            );

            if (!renewed) {
                return createOutcome(event, 'lease_lost');
            }

            if (controller.signal.aborted) {
                return createOutcome(
                    event,
                    'shutdown_pending',
                );
            }

            heartbeatPromise = runHeartbeat().catch(() => {
                loseLease();
            });

            let failureCode = null;
            let retryable = false;
            let handler = null;
            let payload = null;

            if (event.payloadValid !== true) {
                failureCode =
                    OUTBOX_FAILURE_CODE.INVALID_PAYLOAD;
            }

            if (!failureCode) {
                try {
                    assertOutboxEventType(event.eventType);
                    assertOutboxAggregateType(event.aggregateType);
                    assertOutboxAggregateId(event.aggregateId);

                    const attempts =
                        normalizeOutboxAttemptCount(
                            event.attemptCount,
                        );

                    if (
                        attempts < 1 ||
                        attempts > execution.maxAttempts
                    ) {
                        throw new TypeError(
                            'Invalid event attempt count.',
                        );
                    }
                } catch {
                    failureCode =
                        OUTBOX_FAILURE_CODE.INVALID_EVENT;
                }
            }

            if (!failureCode) {
                handler = eventRegistry.get(event.eventType);

                if (!handler) {
                    failureCode =
                        OUTBOX_FAILURE_CODE.HANDLER_NOT_REGISTERED;
                } else if (
                    handler.aggregateType !== event.aggregateType
                ) {
                    failureCode =
                        OUTBOX_FAILURE_CODE.INVALID_EVENT;
                }
            }

            if (!failureCode) {
                try {
                    payload =
                        await eventRegistry.validateEvent(event);
                } catch {
                    failureCode =
                        OUTBOX_FAILURE_CODE.INVALID_PAYLOAD;
                }
            }

            if (
                !failureCode &&
                !controller.signal.aborted
            ) {
                try {
                    await handler.execute(
                        Object.freeze({
                            publicId: event.publicId,
                            eventType: event.eventType,
                            aggregateType: event.aggregateType,
                            aggregateId: event.aggregateId,
                            payload,
                            attemptNumber: event.attemptCount,
                            maxAttempts: execution.maxAttempts,
                            idempotencyKey: event.publicId,
                            signal: controller.signal,
                        }),
                    );
                } catch {
                    failureCode =
                        OUTBOX_FAILURE_CODE.HANDLER_FAILED;

                    retryable = true;
                }
            }

            await stopHeartbeat();

            if (leaseLost) {
                return createOutcome(event, 'lease_lost');
            }

            if (controller.signal.aborted) {
                return createOutcome(
                    event,
                    'shutdown_pending',
                );
            }

            // Renew once more before the terminal transition.
            // The repository independently checks ownership.
            const finalRenewal = await renewOutboxLease(
                ownership,
                execution,
            );

            if (!finalRenewal) {
                return createOutcome(event, 'lease_lost');
            }

            if (controller.signal.aborted) {
                return createOutcome(
                    event,
                    'shutdown_pending',
                );
            }

            if (failureCode) {
                return await recordFailure(
                    event,
                    ownership,
                    failureCode,
                    retryable,
                );
            }

            const completed = await completeOutboxEvent(
                ownership,
                execution,
            );

            return createOutcome(
                event,
                completed ? 'processed' : 'lease_lost',
            );
        } finally {
            await stopHeartbeat();

            if (signal) {
                signal.removeEventListener(
                    'abort',
                    abortExecution,
                );
            }

            active.delete(ownership.eventId);
        }
    }

    async function recover(batchSize) {
        const empty = Object.freeze({
            recovered: 0,
            retried: 0,
            failed: 0,
            exhausted: 0,
        });

        if (
            !execution.enabled ||
            !accepting ||
            recoveryInProgress
        ) {
            return empty;
        }

        assertSealedRegistry();

        const limit =
            normalizeOutboxClaimBatchSize(batchSize);

        recoveryInProgress = true;

        try {
            const recovered =
                await recoverExpiredOutboxLeases({
                    batchSize: limit,
                    options: execution,
                });

            pruneReservations();

            const exhausted = accepting
                ? await reconcileExhaustedOutboxEvents({
                    batchSize: limit,
                    options: execution,
                })
                : 0;

            return Object.freeze({
                recovered: recovered.recovered,
                retried: recovered.retried,
                failed: recovered.failed,
                exhausted,
            });
        } finally {
            recoveryInProgress = false;
        }
    }

    function stopAccepting() {
        accepting = false;
        reservations.clear();

        return getState();
    }

    function abortActive() {
        stopAccepting();

        for (const entry of active.values()) {
            entry.controller.abort();
            entry.heartbeatController.abort();
        }

        return getState();
    }

    function getState() {
        pruneReservations();

        return Object.freeze({
            enabled: execution.enabled,
            accepting,
            registrySealed: eventRegistry.isSealed(),
            concurrency: execution.concurrency,
            activeCount: active.size,
            reservedCount: reservations.size,
            claimInProgress,
            recoveryInProgress,
        });
    }

    return Object.freeze({
        claim,
        executeClaimedEvent,
        recover,
        stopAccepting,
        abortActive,
        getState,
    });
}
