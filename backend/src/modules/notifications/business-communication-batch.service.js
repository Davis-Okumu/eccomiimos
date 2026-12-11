import {
    BUSINESS_COMMUNICATION_BATCH_LIMITS,
    assertCommunicationBatchId,
    normalizeCommunicationBatchOptions,
} from './business-communication-batch.repository.js';

export function createBusinessCommunicationBatchProcessor({
    withTransaction,
    listEvents,
    materialize,
} = {}) {
    for (const dependency of [
        withTransaction,
        listEvents,
        materialize,
    ]) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                'Complete communication batch dependencies required.',
            );
        }
    }

    let running = false;
    let accepting = true;

    function getState() {
        return Object.freeze({
            running,
            accepting,
            deliveryAuthorized: false,
            queueAuthorized: false,
        });
    }

    function stopAccepting() {
        accepting = false;

        return getState();
    }

    async function runBatch({
        cursor = null,
        limit = BUSINESS_COMMUNICATION_BATCH_LIMITS.defaultBatchSize,
        signal,
    } = {}) {
        const options =
            normalizeCommunicationBatchOptions({
                cursor,
                limit,
            });

        if (
            signal !== undefined &&
            typeof signal.aborted !== 'boolean'
        ) {
            throw new TypeError('Invalid cancellation signal.');
        }

        if (!accepting) {
            throw new Error(
                'Communication batch processor is stopping.',
            );
        }

        if (running) {
            throw new Error(
                'Communication batch is already running.',
            );
        }

        const summary = {
            eventsScanned: 0,
            eventsProcessed: 0,
            channelsInspected: 0,
            draftsCreated: 0,
            existingDrafts: 0,
            blockedChannels: 0,
            failedChannels: 0,
            skippedUnsupportedChannels: 0,
            aborted: false,
            nextCursor: cursor,
            complete: false,
            deliveryAuthorized: false,
            queueAuthorized: false,
        };

        const shouldStop = () =>
            !accepting || signal?.aborted === true;

        running = true;

        try {
            if (shouldStop()) {
                summary.aborted = true;

                return Object.freeze(summary);
            }

            const ids = await withTransaction(
                connection =>
                    listEvents(options, connection),
            );

            if (
                !Array.isArray(ids) ||
                ids.length > limit
            ) {
                throw new Error(
                    'Invalid communication scan result.',
                );
            }

            // Validate the complete result before processing
            // any event from the batch.
            let previous = cursor;

            for (const eventId of ids) {
                assertCommunicationBatchId(eventId);

                if (
                    previous !== null &&
                    eventId <= previous
                ) {
                    throw new Error(
                        'Invalid event scan ordering.',
                    );
                }

                previous = eventId;
            }

            summary.eventsScanned = ids.length;

            for (const eventId of ids) {
                if (shouldStop()) {
                    summary.aborted = true;
                    break;
                }

                let eventComplete = true;

                for (
                    const channel of
                    BUSINESS_COMMUNICATION_BATCH_LIMITS.channels
                ) {
                    if (shouldStop()) {
                        eventComplete = false;
                        summary.aborted = true;
                        break;
                    }

                    summary.channelsInspected++;

                    try {
                        /*
                         * Isolate each channel in its own
                         * transaction, including all ownership,
                         * suppression and preference rechecks.
                         */
                        const outcome = await withTransaction(
                            async connection => {
                                const result =
                                    await materialize(
                                        eventId,
                                        channel,
                                        connection,
                                    );

                                if (
                                    !result ||
                                    result.deliveryAllowed !== false ||
                                    result.queueAllowed !== false
                                ) {
                                    throw new Error(
                                        'Unexpected delivery authorization.',
                                    );
                                }

                                if (
                                    result.status !== 'draft' &&
                                    result.status !== 'blocked'
                                ) {
                                    throw new Error(
                                        'Unexpected materialization result.',
                                    );
                                }

                                if (
                                    result.status === 'draft' &&
                                    typeof result.created !== 'boolean'
                                ) {
                                    throw new Error(
                                        'Invalid draft persistence result.',
                                    );
                                }

                                return result;
                            },
                        );

                        if (outcome.status === 'draft') {
                            if (outcome.created) {
                                summary.draftsCreated++;
                            } else {
                                summary.existingDrafts++;
                            }
                        } else if (
                            outcome.reason === 'CHANNEL_NOT_REGISTERED'
                        ) {
                            summary.skippedUnsupportedChannels++;
                        } else {
                            summary.blockedChannels++;
                        }
                    } catch {
                        /*
                         * Do not return exception messages,
                         * customer addresses or message bodies.
                         *
                         * Failed events are revisited during a
                         * later sweep, not immediately retried.
                         */
                        summary.failedChannels++;
                    }
                }

                if (!eventComplete) {
                    break;
                }

                summary.eventsProcessed++;
                summary.nextCursor = eventId;
            }

            if (
                !summary.aborted &&
                summary.eventsProcessed === ids.length &&
                ids.length < limit
            ) {
                summary.complete = true;
                summary.nextCursor = null;
            }

            return Object.freeze(summary);
        } finally {
            running = false;
        }
    }

    return Object.freeze({
        runBatch,
        getState,
        stopAccepting,
    });
}