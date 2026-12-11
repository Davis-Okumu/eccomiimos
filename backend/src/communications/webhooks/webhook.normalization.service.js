import {
    assertWebhookRecord,
    assertWebhookIdentifier,
    assertWebhookEventType,
    normalizeWebhookTimestamp,
} from './webhook.policy.js';

export function normalizeWebhookEvent(input) {
    assertWebhookRecord(input, [
        'providerEventId',
        'providerMessageId',
        'eventType',
        'occurredAt',
    ]);

    const providerEventId =
        input.providerEventId == null
            ? null
            : assertWebhookIdentifier(input.providerEventId);

    const providerMessageId =
        input.providerMessageId == null
            ? null
            : assertWebhookIdentifier(input.providerMessageId);

    const eventType = assertWebhookEventType(input.eventType);

    const occurredAt =
        input.occurredAt == null
            ? null
            : normalizeWebhookTimestamp(input.occurredAt);

    return Object.freeze({
        providerEventId,
        providerMessageId,
        eventType,
        occurredAt,
        sanitizedPayload: Object.freeze({
            schemaVersion: 1,
            eventType,
        }),
    });
}

export function createWebhookNormalizer({ normalizeProviderEvent }) {
    if (typeof normalizeProviderEvent !== 'function') {
        throw new TypeError('Provider event normalizer required.');
    }

    async function normalize(rawBody, account) {
        if (!Buffer.isBuffer(rawBody)) {
            throw new TypeError('Raw webhook payload required.');
        }

        const result = await normalizeProviderEvent({
            rawBody: Buffer.from(rawBody),
            account,
        });

        return normalizeWebhookEvent(result);
    }

    return Object.freeze({ normalize });
}
