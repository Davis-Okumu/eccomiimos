import {
    createPaymentInboxRepository,
} from './online-payment-inbox.repository.js';

import {
    createPaymentInboxProcessor,
} from './online-payment-inbox.processor.js';

import {
    createPaymentWebhookService,
} from './online-payment-webhook.service.js';

export function createPaymentInboxApplication({
    registry,
    paymentRepository,
    enabled = false,
    inbox = createPaymentInboxRepository(),
    applyEvent = createPaymentInboxProcessor(),
} = {}) {
    if (!registry || !paymentRepository) {
        throw new Error('Payment inbox dependencies missing.');
    }

    const ready =
        enabled === true &&
        registry.enabled === true;

    const guardedInbox = {
        async enqueueUnique(event) {
            const result = await inbox.enqueueUnique(event);

            if (result.conflict === true) {
                throw new Error('Conflicting webhook evidence.');
            }

            return result;
        },
    };

    const webhook = createPaymentWebhookService({
        registry,
        repository: paymentRepository,
        inbox: guardedInbox,
        enabled: ready,
    });

    let running = false;

    async function run({
        limit = 25,
        signal,
    } = {}) {
        if (!ready || running || signal?.aborted) {
            return Object.freeze({
                skipped: true,
                processed: 0,
            });
        }

        running = true;

        try {
            return await inbox.processBatch({
                applyEvent,
                limit,
                signal,
            });
        } finally {
            running = false;
        }
    }

    return Object.freeze({
        ready,
        webhook,
        run,
    });
}