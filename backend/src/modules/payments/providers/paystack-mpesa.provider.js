import {
    createProviderHttp,
    PaymentProviderError,
    requireMinorAmount,
    requireProviderReference,
} from './provider-http.js';

import {
    createPaystackProvider,
} from './paystack.provider.js';

import {
    normalizeMpesaPhone,
} from '../online-payment-phone.policy.js';

export function createPaystackMpesaProvider(
    config,
    options = {},
) {
    if (
        !config?.enabled ||
        config.baseUrl !== 'https://api.paystack.co'
    ) {
        throw new Error('Paystack M-Pesa configuration unavailable.');
    }

    const common = createPaystackProvider(
        config,
        options,
    );

    const request = createProviderHttp({
        baseUrl: config.baseUrl,
        timeoutMs: options.timeoutMs,
        fetchImpl: options.fetchImpl,
    });

    async function initiate(input) {
        const amount = requireMinorAmount(input.amountMinor);

        if (amount % 100 !== 0 || input.currency !== 'KES') {
            throw new Error('Invalid M-Pesa payment amount.');
        }

        const reference = requireProviderReference(input.reference);

        if (!/^[A-Za-z0-9.=-]+$/.test(reference)) {
            throw new Error('Invalid Paystack transaction reference.');
        }

        const phone = normalizeMpesaPhone(input.phone);
        const email = String(input.email ?? '').trim();

        if (
            email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            throw new Error('Invalid customer email.');
        }

        const response = await request('/charge', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${config.secretKey}`,
            },
            body: {
                email,
                amount,
                currency: 'KES',
                reference,
                mobile_money: {
                    phone,
                    provider: 'mpesa',
                },
            },
        });

        if (
            response.status !== true ||
            response.data?.reference !== reference ||
            !['pay_offline', 'pending', 'success'].includes(
                response.data?.status,
            )
        ) {
            throw new PaymentProviderError(
                'MPESA_CHARGE_UNCONFIRMED',
                { uncertain: true },
            );
        }

        // Even an immediate success response must undergo
        // independent verification before financial settlement.
        return Object.freeze({
            provider: 'paystack',
            providerReference: reference,
            status: 'pending',
            action: 'mobile_authorization',
            checkoutUrl: null,
        });
    }

    async function verify(reference) {
        // Reuse the authenticated transaction verification endpoint.
        // The financial policy independently checks the channel,
        // reference, amount, currency and environment.
        return common.verify(reference);
    }

    return Object.freeze({
        ...common,
        id: 'paystack',
        method: 'mpesa',
        initiate,
        verify,
    });
}
