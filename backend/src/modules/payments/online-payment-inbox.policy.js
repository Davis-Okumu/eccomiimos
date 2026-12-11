import { createHash } from 'node:crypto';

import {
    createWebhookIdentity,
    assertWebhookReference,
} from './online-payment-webhook.policy.js';

function hash(value) {
    return createHash('sha256')
        .update(JSON.stringify(value))
        .digest('hex');
}

export function normalizeInboxEvent(event) {
    if (!event || typeof event !== 'object') {
        throw new Error('Invalid payment inbox event.');
    }

    const identity = createWebhookIdentity({
        provider: event.provider,
        mode: event.mode,
        eventType: event.eventType,
        reference: event.reference,
    });

    if (event.identity !== identity) {
        throw new Error('Webhook identity mismatch.');
    }

    let evidence;

    if (event.provider === 'paystack') {
        if (
            event.signatureVerified !== true ||
            event.eventType !== 'charge.success' ||
            event.evidence?.providerReference !== event.reference
        ) {
            throw new Error('Unverified card webhook.');
        }

        evidence = {
            providerReference: event.reference,
        };
    } else if (event.provider === 'mpesa') {
        if (
            event.signatureVerified !== false ||
            event.eventType !== 'stk.callback'
        ) {
            throw new Error('Invalid mobile webhook provenance.');
        }

        const input = event.evidence;

        if (
            !input ||
            input.provider !== 'mpesa' ||
            input.checkoutRequestId !== event.reference
        ) {
            throw new Error('Invalid mobile webhook correlation.');
        }

        const resultCode = String(input.resultCode);

        if (!/^\d{1,10}$/.test(resultCode)) {
            throw new Error('Invalid mobile result code.');
        }

        const successful = resultCode === '0';

        if (successful !== input.successful) {
            throw new Error('Inconsistent mobile callback result.');
        }

        if (
            successful &&
            (
                !Number.isSafeInteger(input.amountMinor) ||
                input.amountMinor <= 0
            )
        ) {
            throw new Error('Invalid mobile callback amount.');
        }

        evidence = {
            provider: 'mpesa',
            checkoutRequestId: event.reference,
            merchantRequestId: assertWebhookReference(
                input.merchantRequestId,
            ),
            resultCode,
            successful,
            amountMinor: successful
                ? input.amountMinor
                : null,
            receiptNumber: successful
                ? assertWebhookReference(input.receiptNumber)
                : null,
        };
    } else {
        throw new Error('Unsupported inbox provider.');
    }

    const payload = {
        identity,
        provider: event.provider,
        mode: event.mode,
        eventType: event.eventType,
        reference: event.reference,
        signatureVerified: event.signatureVerified,
        evidence,
    };

    return Object.freeze({
        ...payload,
        payloadHash: hash(payload),
    });
}

export function classifyInboxDuplicate(existing, incoming) {
    if (
        existing.externalEventId !== incoming.identity ||
        existing.provider !== incoming.provider
    ) {
        throw new Error('Inbox event identity mismatch.');
    }

    return existing.payloadHash === incoming.payloadHash
        ? 'duplicate'
        : 'conflict';
}

export function assertInboxBatchLimit(limit) {
    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new Error('Invalid webhook batch limit.');
    }

    return limit;
}