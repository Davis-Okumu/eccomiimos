import {
    trustedCheckoutUrl,
} from './payment.utils.js';

export function createPaymentApi({ request }) {
    if (typeof request !== 'function') {
        throw new TypeError(
            'Authenticated payment transport required.',
        );
    }

    return Object.freeze({
        getMethods() {
            return request({
                method: 'GET',
                path: '/payments/online/methods',
            });
        },

        initiate(input) {
            return request({
                method: 'POST',
                path: '/payments/online/initiate',
                body: {
                    invoicePublicId: input.invoicePublicId,
                    method: input.method,
                    amountMinor: input.amountMinor,
                    idempotencyKey: input.idempotencyKey,
                },
            });
        },

        getStatus(publicId) {
            return request({
                method: 'GET',
                path:
                    '/payments/online/' +
                    encodeURIComponent(publicId) +
                    '/status',
            });
        },

        getHistory() {
            return request({
                method: 'GET',
                path: '/payments',
            });
        },

        getReceipt(publicId) {
            return request({
                method: 'GET',
                path:
                    '/payments/' +
                    encodeURIComponent(publicId) +
                    '/receipt',
            });
        },

        checkoutUrl(payment) {
            if (
                payment?.method !== 'card' ||
                payment?.status !== 'pending'
            ) {
                return null;
            }

            return trustedCheckoutUrl(
                payment.checkoutUrl,
            );
        },
    });
}