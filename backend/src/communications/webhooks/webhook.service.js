import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    consumeAuthenticatedWebhook,
} from './webhook.authentication.js';

import {
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

import {
    persistWebhookEvent,
} from './webhook.repository.js';

export function createWebhookIngestionService({
    authentication,
    fingerprint,
    normalizer,
}) {
    if (
        typeof authentication?.authenticate !== 'function' ||
        typeof fingerprint?.fingerprintPayload !== 'function' ||
        typeof fingerprint?.createDeduplicationKey !== 'function' ||
        typeof normalizer?.normalize !== 'function'
    ) {
        throw new TypeError('Webhook dependencies unavailable.');
    }

    async function ingest(input) {
        assertWebhookActivationAllowed();

        const proof = await authentication.authenticate(input);

        const rawBody = consumeAuthenticatedWebhook(proof);

        try {
            const event = await normalizer.normalize(
                rawBody,
                proof.account,
            );

            const payloadHash = fingerprint.fingerprintPayload(
                proof.account,
                rawBody,
            );

            const deduplicationKey =
                fingerprint.createDeduplicationKey({
                    account: proof.account,
                    providerEventId: event.providerEventId,
                    payloadHash,
                });

            return await withTransaction(
                async (connection) => persistWebhookEvent({
                    account: proof.account,
                    event,
                    payloadHash,
                    deduplicationKey,
                }, connection),
                {
                    isolationLevel:
                        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
                },
            );
        } finally {
            rawBody.fill(0);
        }
    }

    return Object.freeze({ ingest });
}

export function getWebhookIngestionCapabilities() {
    return Object.freeze({
        authenticatedIngestionPrepared: true,
        transactionalPersistencePrepared: true,
        eventIdentityDeduplication: true,
        conflictingPayloadRejection: true,
        rawPayloadPersistence: false,
        concreteProviderAdapters: false,
        persistentFingerprintKeyRegistration: false,
        runtimeVerified: false,
        ingestionActivationReady: false,
    });
}
