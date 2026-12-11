import { createHash } from 'node:crypto';

import {
    decimalToMinor,
} from './online-payment.policy.js';

function validReference(value, maximum = 200) {
    return (
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= maximum &&
        /^[A-Za-z0-9_.=-]+$/.test(value)
    );
}

export function parseMpesaCallback(body) {
    const callback = body?.Body?.stkCallback;

    if (!callback || typeof callback !== 'object') {
        throw new Error('Invalid M-Pesa callback.');
    }

    const checkoutRequestId = callback.CheckoutRequestID;
    const merchantRequestId = callback.MerchantRequestID;

    if (
        !validReference(checkoutRequestId) ||
        !validReference(merchantRequestId)
    ) {
        throw new Error('Invalid callback references.');
    }

    const resultCode = String(callback.ResultCode ?? '');

    if (!/^\d{1,10}$/.test(resultCode)) {
        throw new Error('Invalid callback result.');
    }

    if (resultCode !== '0') {
        return Object.freeze({
            provider: 'mpesa',
            checkoutRequestId,
            merchantRequestId,
            resultCode,
            successful: false,
        });
    }

    const items = callback.CallbackMetadata?.Item;

    if (!Array.isArray(items) || items.length > 20) {
        throw new Error('Invalid callback metadata.');
    }

    const metadata = new Map();

    for (const item of items) {
        if (
            typeof item?.Name !== 'string' ||
            metadata.has(item.Name)
        ) {
            throw new Error('Invalid callback metadata item.');
        }

        metadata.set(item.Name, item.Value);
    }

    const receiptNumber = metadata.get('MpesaReceiptNumber');

    if (!validReference(receiptNumber, 50)) {
        throw new Error('Invalid M-Pesa receipt reference.');
    }

    return Object.freeze({
        provider: 'mpesa',
        checkoutRequestId,
        merchantRequestId,
        resultCode,
        successful: true,
        amountMinor: decimalToMinor(metadata.get('Amount')),
        receiptNumber,
    });
}

export function parsePaystackWebhook(
    provider,
    rawBody,
    signature,
) {
    if (
        !provider.authenticateWebhook(rawBody, signature)
    ) {
        throw new Error('Invalid webhook authentication.');
    }

    let payload;

    try {
        payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
        throw new Error('Invalid webhook payload.');
    }

    if (payload.event !== 'charge.success') {
        return Object.freeze({
            accepted: false,
            ignored: true,
        });
    }

    const reference = payload.data?.reference;

    if (!validReference(reference, 100)) {
        throw new Error('Invalid webhook reference.');
    }

    return Object.freeze({
        accepted: true,
        provider: 'paystack',
        reference,
        event: 'charge.success',
        eventHash: createHash('sha256')
            .update(rawBody)
            .digest('hex'),
    });
}
