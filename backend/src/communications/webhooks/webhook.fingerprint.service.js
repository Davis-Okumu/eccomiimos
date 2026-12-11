import {
    createHmac,
    timingSafeEqual,
} from 'node:crypto';

import {
    normalizeWebhookAccount,
    copyWebhookPayload,
    assertWebhookIdentifier,
    assertWebhookFingerprint,
} from './webhook.policy.js';

export function createWebhookFingerprintService({ secret }) {
    if (!Buffer.isBuffer(secret) || secret.length !== 32) {
        throw new TypeError(
            'A dedicated 32-byte webhook fingerprint key is required.',
        );
    }

    const root = Buffer.from(secret);

    const key = createHmac('sha256', root)
        .update('eccomiimos:webhook-fingerprint:v1')
        .digest();

    root.fill(0);

    function fingerprintPayload(account, payload) {
        const identity = normalizeWebhookAccount(account);
        const rawBody = copyWebhookPayload(payload);

        try {
            return createHmac('sha256', key)
                .update(JSON.stringify([
                    'payload:v1',
                    identity.provider,
                    identity.providerAccountKey,
                    identity.channel,
                ]))
                .update('\0')
                .update(rawBody)
                .digest('hex');
        } finally {
            rawBody.fill(0);
        }
    }

    function createDeduplicationKey({
        account,
        providerEventId,
        payloadHash,
    }) {
        const identity = normalizeWebhookAccount(account);

        assertWebhookFingerprint(payloadHash);

        if (providerEventId !== null) {
            assertWebhookIdentifier(providerEventId);
        }

        return createHmac('sha256', key)
            .update(JSON.stringify([
                'deduplication:v1',
                identity.provider,
                identity.providerAccountKey,
                identity.channel,
                providerEventId === null ? 'payload' : 'event',
                providerEventId ?? payloadHash,
            ]))
            .digest('hex');
    }

    function matches(left, right) {
        assertWebhookFingerprint(left);
        assertWebhookFingerprint(right);

        return timingSafeEqual(
            Buffer.from(left, 'hex'),
            Buffer.from(right, 'hex'),
        );
    }

    return Object.freeze({
        fingerprintPayload,
        createDeduplicationKey,
        matches,
    });
}
