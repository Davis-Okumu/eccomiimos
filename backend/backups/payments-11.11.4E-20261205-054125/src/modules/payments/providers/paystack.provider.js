import {
    createHmac,
    timingSafeEqual,
} from 'node:crypto';

import {
    createProviderHttp,
    PaymentProviderError,
    requireMinorAmount,
    requireProviderReference,
} from './provider-http.js';

export function createPaystackProvider(
    config,
    options = {},
) {
    if (!config.enabled) {
        throw new Error('Card payments are disabled.');
    }

    const request = createProviderHttp({
        baseUrl: config.baseUrl,
        timeoutMs: options.timeoutMs,
        fetchImpl: options.fetchImpl,
    });

    const headers = {
        Authorization: `Bearer ${config.secretKey}`,
    };

    async function initiate(input) {
        const amount = requireMinorAmount(
            input.amountMinor,
        );

        const reference = requireProviderReference(
            input.reference,
        );

        if (!/^[A-Za-z0-9.=-]+$/.test(reference)) {
            throw new Error('Invalid Paystack reference.');
        }

        const email = String(input.email ?? '').trim();

        if (
            email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            throw new Error('Invalid customer email.');
        }

        if (input.currency !== 'KES') {
            throw new Error('Unsupported payment currency.');
        }

        const result = await request(
            '/transaction/initialize',
            {
                method: 'POST',
                headers,
                body: {
                    email,
                    amount,
                    currency: 'KES',
                    reference,
                    callback_url: config.callbackUrl,
                    channels: ['card'],
                },
            },
        );

        if (
            result.status !== true ||
            result.data?.reference !== reference
        ) {
            throw new PaymentProviderError(
                'CARD_INITIATION_UNCONFIRMED',
                { uncertain: true },
            );
        }

        let checkout;

        try {
            checkout = new URL(
                result.data.authorization_url,
            );
        } catch {
            throw new PaymentProviderError(
                'CARD_INVALID_CHECKOUT_URL',
                { uncertain: true },
            );
        }

        if (
            checkout.protocol !== 'https:' ||
            checkout.hostname !== 'checkout.paystack.com' ||
            checkout.username ||
            checkout.password
        ) {
            throw new PaymentProviderError(
                'CARD_INVALID_CHECKOUT_URL',
                { uncertain: true },
            );
        }

        return Object.freeze({
            provider: 'paystack',
            status: 'pending',
            providerReference: reference,
            action: 'redirect',
            checkoutUrl: checkout.toString(),
        });
    }

    async function verify(providerReference) {
        const reference = requireProviderReference(
            providerReference,
        );

        const result = await request(
            `/transaction/verify/${encodeURIComponent(reference)}`,
            { headers },
        );

        const data = result.data;

        if (
            result.status !== true ||
            !data ||
            data.reference !== reference
        ) {
            throw new PaymentProviderError(
                'CARD_VERIFICATION_UNCONFIRMED',
            );
        }

        const amount = requireMinorAmount(data.amount);

        return Object.freeze({
            provider: 'paystack',
            providerReference: reference,
            status: data.status === 'success'
                ? 'provider_success'
                : 'unresolved',
            amountMinor: amount,
            currency: data.currency,
            channel: data.channel,
            domain: data.domain,
            settlementAuthorized: false,
        });
    }

    function authenticateWebhook(rawBody, signature) {
        if (
            !Buffer.isBuffer(rawBody) ||
            rawBody.length === 0 ||
            rawBody.length > 262144 ||
            typeof signature !== 'string' ||
            !/^[a-fA-F0-9]{128}$/.test(signature)
        ) {
            return false;
        }

        const expected = createHmac(
            'sha512',
            config.secretKey,
        ).update(rawBody).digest();

        return timingSafeEqual(
            expected,
            Buffer.from(signature, 'hex'),
        );
    }

    return Object.freeze({
        id: 'paystack',
        method: 'card',
        initiate,
        verify,
        authenticateWebhook,
    });
}
