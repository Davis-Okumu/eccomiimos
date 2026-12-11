import { createHash } from 'node:crypto';

export const MAX_WEBHOOK_BYTES = 262144;

export function assertWebhookBody(rawBody) {
    if (
        !Buffer.isBuffer(rawBody) ||
        rawBody.length === 0 ||
        rawBody.length > MAX_WEBHOOK_BYTES
    ) {
        throw new Error('Invalid webhook request body.');
    }

    return rawBody;
}

export function assertProviderEnvironment(mode) {
    if (!['sandbox', 'production'].includes(mode)) {
        throw new Error('Invalid provider environment.');
    }

    return mode;
}

export function assertWebhookReference(reference) {
    if (
        typeof reference !== 'string' ||
        !/^[A-Za-z0-9_.=-]{1,100}$/.test(reference)
    ) {
        throw new Error('Invalid webhook reference.');
    }

    return reference;
}

export function createWebhookIdentity({
    provider,
    mode,
    eventType,
    reference,
}) {
    if (!['paystack', 'mpesa'].includes(provider)) {
        throw new Error('Unsupported webhook provider.');
    }

    assertProviderEnvironment(mode);
    assertWebhookReference(reference);

    if (
        typeof eventType !== 'string' ||
        !/^[a-z0-9_.-]{1,80}$/.test(eventType)
    ) {
        throw new Error('Invalid webhook event type.');
    }

    return createHash('sha256')
        .update(JSON.stringify([
            provider,
            mode,
            eventType,
            reference,
        ]))
        .digest('hex');
}

export function assertWebhookCorrelation({
    payment,
    provider,
    mode,
    reference,
}) {
    if (!payment || typeof payment !== 'object') {
        throw new Error('Payment correlation unavailable.');
    }

    if (
        payment.provider !== provider ||
        payment.mode !== mode
    ) {
        throw new Error('Payment provider correlation failed.');
    }

    if (
        payment.providerReference !== reference &&
        !(
            provider === 'paystack' &&
            payment.reference === reference
        )
    ) {
        throw new Error('Payment reference correlation failed.');
    }

    if (
        provider === 'paystack' &&
        payment.method !== 'card'
    ) {
        throw new Error('Card payment correlation failed.');
    }

    if (
        provider === 'mpesa' &&
        payment.method !== 'mpesa'
    ) {
        throw new Error('Mobile payment correlation failed.');
    }

    return payment;
}

export function sanitizeWebhookResult({
    accepted = false,
    duplicate = false,
    disposition = 'ignored',
} = {}) {
    const allowed = [
        'ignored',
        'queued',
        'duplicate',
        'review_required',
    ];

    if (!allowed.includes(disposition)) {
        throw new Error('Invalid webhook disposition.');
    }

    return Object.freeze({
        accepted: accepted === true,
        duplicate: duplicate === true,
        disposition,
    });
}