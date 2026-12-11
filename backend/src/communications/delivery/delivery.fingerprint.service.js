import {
    createHmac,
    timingSafeEqual,
} from 'node:crypto';

import {
    normalizeProviderMessage,
} from '../providers/provider.contract.js';

import {
    assertDeliveryChannel,
    assertDispatchFingerprint,
} from './delivery.policy.js';

function assertSecret(secret) {
    if (
        !Buffer.isBuffer(secret) ||
        secret.length !== 32
    ) {
        throw new TypeError(
            'A dedicated 32-byte dispatch fingerprint key is required.',
        );
    }

    return Buffer.from(secret);
}

function assertProviderAccountKey(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(value)
    ) {
        throw new TypeError(
            'Invalid provider account key.',
        );
    }

    return value;
}

export function createDispatchFingerprintService({
    secret,
}) {
    const rootKey = assertSecret(secret);

    const key = createHmac('sha256', rootKey)
        .update(
            'eccomiimos:dispatch-request-fingerprint:v1',
            'utf8',
        )
        .digest();

    rootKey.fill(0);

    function fingerprint({
        channel,
        provider,
        providerAccountKey,
        message,
    }) {
        assertDeliveryChannel(channel);
        assertProviderAccountKey(provider);
        assertProviderAccountKey(providerAccountKey);

        const normalized = normalizeProviderMessage(
            message,
            channel,
        );

        return createHmac('sha256', key)
            .update(
                JSON.stringify([
                    'eccomiimos:dispatch-request:v1',
                    channel,
                    provider,
                    providerAccountKey,
                    normalized,
                ]),
                'utf8',
            )
            .digest('hex');
    }

    function matches(input, expectedFingerprint) {
        assertDispatchFingerprint(expectedFingerprint);

        const actual = fingerprint(input);

        return timingSafeEqual(
            Buffer.from(actual, 'hex'),
            Buffer.from(expectedFingerprint, 'hex'),
        );
    }

    return Object.freeze({
        fingerprint,
        matches,
    });
}

export function getDispatchFingerprintCapabilities() {
    return Object.freeze({
        keyedRequestFingerprint: true,
        providerAccountBinding: true,
        channelBinding: true,
        normalizedMessageBinding: true,
        constantTimeComparison: true,
        persistentKeyRegistration: false,
        dispatchIntegrationReady: false,
        runtimeVerified: false,
    });
}
