import { config } from '../../config/env.js';

import {
    getPaymentOperationsApplication,
} from './online-payment-operational.application.js';

export function createPaymentLifecycle({
    application = getPaymentOperationsApplication(),
    intervalSeconds =
        config.jobs.paymentReconcileIntervalSeconds,
    onEvent = () => {},
    setTimer = setTimeout,
    cancelTimer = clearTimeout,
} = {}) {
    if (
        !Number.isInteger(intervalSeconds) ||
        intervalSeconds < 10 ||
        intervalSeconds > 86400
    ) {
        throw new Error(
            'Invalid payment reconciliation interval.',
        );
    }

    if (
        typeof onEvent !== 'function' ||
        typeof setTimer !== 'function' ||
        typeof cancelTimer !== 'function'
    ) {
        throw new TypeError(
            'Invalid payment lifecycle dependencies.',
        );
    }

    const operations = application?.operations;

    const ready =
        application?.ready === true &&
        operations?.ready === true &&
        typeof operations.run === 'function' &&
        typeof operations.stopAccepting === 'function';

    const intervalMs = intervalSeconds * 1000;
    const controller = new AbortController();

    let started = false;
    let stopped = false;
    let timer = null;
    let inFlight = null;
    let shutdownPromise = null;

    function emit(type) {
        try {
            const result = onEvent(
                Object.freeze({ type }),
            );

            Promise.resolve(result).catch(() => {});
        } catch {
            // Monitoring must not interrupt financial cleanup.
        }
    }

    function schedule(delay) {
        if (
            !ready ||
            !started ||
            stopped ||
            timer !== null ||
            inFlight
        ) {
            return;
        }

        timer = setTimer(() => {
            timer = null;

            if (stopped || !started) {
                return;
            }

            inFlight = Promise.resolve()
                .then(() => {
                    if (controller.signal.aborted) {
                        return;
                    }

                    return operations.run({
                        inboxLimit: 25,
                        reconciliationLimit: 25,
                        signal: controller.signal,
                    });
                })
                .catch(() => {
                    emit('payment_worker_cycle_failed');
                })
                .finally(() => {
                    inFlight = null;

                    if (!stopped) {
                        schedule(intervalMs);
                    }
                });
        }, delay);
    }

    function start() {
        if (!ready || started || stopped) {
            return false;
        }

        started = true;

        emit('payment_worker_started');
        schedule(0);

        return true;
    }

    function stop() {
        if (shutdownPromise) {
            return shutdownPromise;
        }

        stopped = true;

        if (timer !== null) {
            cancelTimer(timer);
            timer = null;
        }

        controller.abort();

        shutdownPromise = (async () => {
            let stopError = null;

            if (ready) {
                try {
                    operations.stopAccepting();
                } catch (error) {
                    stopError = error;
                }
            }

            if (inFlight) {
                await inFlight;
            }

            if (stopError) {
                throw stopError;
            }

            emit('payment_worker_stopped');

            return Object.freeze({
                drained: true,
            });
        })();

        return shutdownPromise;
    }

    function getState() {
        return Object.freeze({
            ready,
            started,
            stopped,
            running: inFlight !== null,
            scheduled: timer !== null,
        });
    }

    return Object.freeze({
        start,
        stop,
        getState,
    });
}