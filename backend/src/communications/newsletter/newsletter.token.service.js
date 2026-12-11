import {
    randomBytes,
    createHash,
} from 'node:crypto';

import {
    assertNewsletterTokenPurpose,
} from './newsletter.policy.js';

import {
    NEWSLETTER_LIMITS,
    NEWSLETTER_TOKEN_PURPOSE,
} from './newsletter.constants.js';

export function assertNewsletterRawToken(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(value)
    ) {
        throw new TypeError('Invalid newsletter token.');
    }

    const decoded = Buffer.from(value, 'base64url');

    if (
        decoded.length !== 32 ||
        decoded.toString('base64url') !== value
    ) {
        throw new TypeError('Noncanonical newsletter token.');
    }

    return value;
}

export function hashNewsletterToken(rawToken, purpose) {
    assertNewsletterRawToken(rawToken);
    assertNewsletterTokenPurpose(purpose);

    return createHash('sha256')
        .update(JSON.stringify([
            'eccomiimos:newsletter-token:v1',
            purpose,
            rawToken,
        ]))
        .digest('hex');
}

export function createNewsletterToken(purpose) {
    assertNewsletterTokenPurpose(purpose);

    const rawToken = randomBytes(
        NEWSLETTER_LIMITS.confirmationTokenBytes,
    ).toString('base64url');

    const lifetimeSeconds =
        purpose === NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION
            ? NEWSLETTER_LIMITS.confirmationLifetimeSeconds
            : NEWSLETTER_LIMITS.unsubscribeLifetimeSeconds;

    return Object.freeze({
        rawToken,
        tokenHash: hashNewsletterToken(rawToken, purpose),
        purpose,
        lifetimeSeconds,
    });
}

export function getNewsletterTokenCapabilities() {
    return Object.freeze({
        cryptographicRandomness: true,
        tokenEntropyBits: 256,
        purposeBoundHashing: true,
        canonicalTokenValidation: true,
        rawTokenDatabasePersistence: false,
        runtimeVerified: false,
        deliveryActivationReady: false,
    });
}
