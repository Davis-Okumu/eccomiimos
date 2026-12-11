import {
    createOnlinePaymentConfig,
} from './online-payment.config.js';

import {
    createMpesaProvider,
} from './providers/mpesa.provider.js';

import {
    createPaystackProvider,
} from './providers/paystack.provider.js';

export function createPaymentProviderRegistry(
    env = process.env,
    options = {},
) {
    const config = createOnlinePaymentConfig(env);
    const providers = new Map();

    const transport = {
        timeoutMs: config.timeoutMs,
        fetchImpl: options.fetchImpl,
    };

    if (config.mpesa.enabled) {
        providers.set(
            'mpesa',
            createMpesaProvider(config.mpesa, transport),
        );
    }

    if (config.card.enabled) {
        providers.set(
            'card',
            createPaystackProvider(config.card, transport),
        );
    }

    function get(method) {
        const provider = providers.get(method);

        if (!provider) {
            throw new Error('Payment method unavailable.');
        }

        return provider;
    }

    function listMethods() {
        return Object.freeze(
            [...providers.entries()].map(
                ([method, provider]) => Object.freeze({
                    code: method,
                    provider: provider.id,
                    name: method === 'mpesa'
                        ? 'M-Pesa'
                        : 'Debit or credit card',
                    configured: true,
                    currency: config.currency,
                    mode: config.mode,
                    checkoutType: method === 'mpesa'
                        ? 'mobile_authorization'
                        : 'hosted_checkout',
                    available: false,
                }),
            ),
        );
    }

    return Object.freeze({
        get,
        listMethods,
        has: method => providers.has(method),
        mode: config.mode,
        enabled: config.enabled,
        settlementConnected: false,
    });
}
