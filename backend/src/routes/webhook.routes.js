import {
    createPaymentWebhookRegistration,
} from '../modules/payments/online-payment-webhook.routes.js';
import {
    createInterfaceRouter,
} from './interface-router.js';

export function createWebhookRouter(options = {}) {
    const existing = options.modules ?? [];

    if (!Array.isArray(existing)) {
        throw new TypeError(
            'Invalid webhook module collection.',
        );
    }

    return createInterfaceRouter('webhooks', {
        ...options,
        modules: [
            ...existing,
            createPaymentWebhookRegistration(),
        ],
    });
}
