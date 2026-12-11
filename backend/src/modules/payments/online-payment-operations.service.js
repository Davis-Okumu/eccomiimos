import {
    assertProcessingLimit,
} from './online-payment-processing.policy.js';

export function createPaymentOperations({
    inbox,
    reconciliation,
    enabled = false,
} = {}) {
    if (
        typeof inbox?.run !== 'function' ||
        typeof reconciliation?.run !== 'function'
    ) {
        throw new Error(
            'Payment operational dependencies missing.',
        );
    }

    let running = false;
    let accepting = true;

    const ready =
        enabled === true &&
        inbox.ready === true;

    function getState() {
        return Object.freeze({
            ready,
            running,
            accepting,
        });
    }

    async function run({
        inboxLimit = 25,
        reconciliationLimit = 25,
        signal,
    } = {}) {
        assertProcessingLimit(inboxLimit);
        assertProcessingLimit(reconciliationLimit);

        if (
            !ready ||
            !accepting ||
            running ||
            signal?.aborted
        ) {
            return Object.freeze({
                skipped: true,
            });
        }

        running = true;

        try {
            const inboxResult = await inbox.run({
                limit: inboxLimit,
                signal,
            });

            if (signal?.aborted || !accepting) {
                return Object.freeze({
                    skipped: false,
                    aborted: true,
                    inbox: inboxResult,
                    reconciliation: null,
                });
            }

            const reconciliationResult =
                await reconciliation.run({
                    limit: reconciliationLimit,
                    signal,
                });

            return Object.freeze({
                skipped: false,
                aborted: signal?.aborted === true,
                inbox: inboxResult,
                reconciliation: reconciliationResult,
            });
        } finally {
            running = false;
        }
    }

    function stopAccepting() {
        accepting = false;
        return getState();
    }

    return Object.freeze({
        ready,
        run,
        getState,
        stopAccepting,
    });
}