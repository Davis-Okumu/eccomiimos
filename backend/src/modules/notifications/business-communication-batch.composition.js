import {
    createBusinessCommunicationBatchProcessor,
} from './business-communication-batch.service.js';

import {
    listFreshBusinessCommunicationIds,
} from './business-communication-batch.repository.js';

/**
 * Runtime activation is deliberately deferred.
 *
 * Do not remove these locks without verifying the actual
 * database, persistent fingerprint configuration, seeded
 * templates and delivery authorization lifecycle.
 */
export const BUSINESS_COMMUNICATION_RUNTIME_ACTIVATION =
    Object.freeze({
        draftProcessingReady: false,
        externalQueueReady: false,
        deliveryWorkerReady: false,
        schedulerReady: false,
    });

export function createBusinessCommunicationBatchApplication({
    resolveSecret,
} = {}) {
    if (typeof resolveSecret !== 'function') {
        throw new TypeError(
            'Trusted persistent security resolver required.',
        );
    }

    let stopped = false;
    let initializing = null;
    let processor = null;

    async function initialize() {
        if (!initializing) {
            initializing = (async () => {
                const secret = await resolveSecret();

                if (secret == null) {
                    throw new Error(
                        'Persistent communication security unavailable.',
                    );
                }

                const [
                    transaction,
                    drafts,
                ] = await Promise.all([
                    import('../../database/transaction.js'),
                    import('./business-communication-draft.composition.js'),
                ]);

                const application =
                    await drafts.createTrustedBusinessDraftApplication({
                        secret,
                    });

                const instance =
                    createBusinessCommunicationBatchProcessor({
                        withTransaction(operation) {
                            return transaction.withTransaction(
                                operation,
                                {
                                    isolationLevel: 'READ COMMITTED',
                                },
                            );
                        },

                        listEvents:
                            listFreshBusinessCommunicationIds,

                        materialize:
                            application.materialize,
                    });

                if (stopped) {
                    instance.stopAccepting();
                }

                processor = instance;

                return processor;
            })();
        }

        try {
            return await initializing;
        } catch (error) {
            initializing = null;

            throw error;
        }
    }

    async function runBatch(options = {}) {
        if (stopped) {
            throw new Error(
                'Business communication runtime stopped.',
            );
        }

        if (
            BUSINESS_COMMUNICATION_RUNTIME_ACTIVATION
                .draftProcessingReady !== true
        ) {
            throw new Error(
                'Business communication processing activation is locked.',
            );
        }

        const instance = await initialize();

        return instance.runBatch(options);
    }

    function stopAccepting() {
        stopped = true;

        processor?.stopAccepting();

        return getState();
    }

    function getState() {
        return Object.freeze({
            initialized: processor !== null,
            stopped,
            running:
                processor?.getState().running === true,
            draftProcessingReady:
                BUSINESS_COMMUNICATION_RUNTIME_ACTIVATION
                    .draftProcessingReady,
            queueAuthorized: false,
            deliveryAuthorized: false,
            schedulerStarted: false,
        });
    }

    return Object.freeze({
        runBatch,
        stopAccepting,
        getState,
    });
}