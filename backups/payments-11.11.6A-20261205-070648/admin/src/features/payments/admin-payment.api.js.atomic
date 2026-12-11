import { normalizeReadiness } from './admin-payment.utils.js';

export const adminPaymentEndpoints = Object.freeze({
    payments: '/payments',
    readiness: '/payments/online/readiness',
    methods: '/payments/methods',
});

function requireTransport(request, authorized) {
    if (authorized !== true || typeof request !== 'function') {
        throw new Error('Authenticated payment transport is unavailable.');
    }
}

export function createAdminPaymentApi({
    request,
    authorized = false,
} = {}) {
    return Object.freeze({
        async getReadiness() {
            requireTransport(request, authorized);

            const response = await request({
                method: 'GET',
                path: adminPaymentEndpoints.readiness,
            });

            return normalizeReadiness(response?.data ?? response);
        },

        async getPayments() {
            requireTransport(request, authorized);

            return request({
                method: 'GET',
                path: adminPaymentEndpoints.payments,
            });
        },

        async getMethods() {
            requireTransport(request, authorized);

            return request({
                method: 'GET',
                path: adminPaymentEndpoints.methods,
            });
        },

        async getPayment(publicId) {
            requireTransport(request, authorized);

            if (
                typeof publicId !== 'string' ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(publicId)
            ) {
                throw new Error('Invalid payment identifier.');
            }

            return request({
                method: 'GET',
                path: `/payments/${encodeURIComponent(publicId)}`,
            });
        },
    });
}