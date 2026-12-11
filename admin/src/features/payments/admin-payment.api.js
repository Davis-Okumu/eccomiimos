import { normalizeReadiness } from './admin-payment.utils.js';

import {
    requirePublicId,
    unwrapPaymentResponse,
    unwrapPaymentPage,
    paymentListParams,
    requireMinorAmount,
    requireIdempotencyKey,
} from './payment-api.contract.js';

const payments = '/admin/payments';

export const adminPaymentEndpoints = Object.freeze({
    payments,
    readiness: `${payments}/online/readiness`,
    methods: `${payments}/methods`,
    operations: `${payments}/online/operations`,
    refunds: `${payments}/online/refunds`,
    invoices: '/admin/invoices',
});

export function createAdminPaymentApi({
    request,
    authorized = false,
} = {}) {
    async function call(method, path, options = {}) {
        const allowed =
            typeof authorized === 'function'
                ? await authorized()
                : authorized;

        if (allowed !== true || typeof request !== 'function') {
            throw new Error('Authenticated payment transport is unavailable.');
        }

        return request({
            method,
            path,
            ...options,
        });
    }

    return Object.freeze({
        async getReadiness(signal) {
            return normalizeReadiness(
                unwrapPaymentResponse(
                    await call(
                        'GET',
                        adminPaymentEndpoints.readiness,
                        { signal }
                    )
                )
            );
        },

        async getPayments(options = {}, signal) {
            return unwrapPaymentPage(
                await call('GET', payments, {
                    params: paymentListParams(options),
                    signal,
                })
            );
        },

        async getMethods(signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    adminPaymentEndpoints.methods,
                    { signal }
                )
            );
        },

        async getPayment(publicId, signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    `${payments}/${requirePublicId(publicId)}`,
                    { signal }
                )
            );
        },

        async getReceipt(publicId, signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    `${payments}/${requirePublicId(publicId)}/receipt`,
                    { signal }
                )
            );
        },

        async getInvoices(options = {}, signal) {
            return unwrapPaymentPage(
                await call('GET', adminPaymentEndpoints.invoices, {
                    params: paymentListParams(options),
                    signal,
                })
            );
        },

        async getOperations(signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    adminPaymentEndpoints.operations,
                    { signal }
                )
            );
        },

        async getRefunds(options = {}, signal) {
            return unwrapPaymentResponse(
                await call('GET', adminPaymentEndpoints.refunds, {
                    params: paymentListParams(options),
                    signal,
                })
            );
        },

        async requestRefund(publicId, input, signal) {
            const reason =
                typeof input?.reason === 'string'
                    ? input.reason.trim()
                    : '';

            if (reason.length < 5 || reason.length > 500) {
                throw new Error('Invalid refund reason.');
            }

            return unwrapPaymentResponse(
                await call(
                    'POST',
                    `${payments}/online/${requirePublicId(publicId)}/refunds`,
                    {
                        data: {
                            amountMinor: requireMinorAmount(input.amountMinor),
                            reason,
                            idempotencyKey: requireIdempotencyKey(
                                input.idempotencyKey
                            ),
                        },
                        signal,
                    }
                )
            );
        },

        async decideRefund(refundId, decision, signal) {
            if (!['approved', 'rejected'].includes(decision)) {
                throw new Error('Invalid refund decision.');
            }

            return unwrapPaymentResponse(
                await call(
                    'PATCH',
                    `${payments}/online/refunds/${requirePublicId(refundId)}/decision`,
                    {
                        data: { decision },
                        signal,
                    }
                )
            );
        },

        async executeRefund() {
            throw new Error('Refund execution is not enabled.');
        },

        async reconcileRefund() {
            throw new Error('Refund reconciliation is not enabled.');
        },
    });
}