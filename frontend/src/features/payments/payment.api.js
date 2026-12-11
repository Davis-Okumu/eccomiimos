import { trustedCheckoutUrl } from './payment.utils.js';

import {
    requirePublicId,
    unwrapPaymentResponse,
    unwrapPaymentPage,
    paymentListParams,
    requireMinorAmount,
    requireIdempotencyKey,
} from './payment-api.contract.js';

const payments = '/client/payments';
const invoices = '/client/invoices';

export function createPaymentApi({ request }) {
    if (typeof request !== 'function') {
        throw new TypeError('Authenticated payment transport required.');
    }

    async function call(method, path, options = {}) {
        return request({
            feature: 'livePayments',
            method,
            path,
            ...options,
        });
    }

    return Object.freeze({
        async getMethods(signal) {
            return unwrapPaymentResponse(
                await call('GET', `${payments}/online/methods`, {
                    signal,
                })
            );
        },

        async getInvoices(options = {}, signal) {
            return unwrapPaymentPage(
                await call('GET', invoices, {
                    params: paymentListParams(options),
                    signal,
                })
            );
        },

        async getInvoice(publicId, signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    `${invoices}/${requirePublicId(publicId)}`,
                    { signal }
                )
            );
        },

        async initiate(input, signal) {
            if (!['mpesa', 'card'].includes(input?.method)) {
                throw new Error('Unsupported payment method.');
            }

            return unwrapPaymentResponse(
                await call('POST', `${payments}/online/initiate`, {
                    data: {
                        invoicePublicId: requirePublicId(
                            input.invoicePublicId
                        ),
                        method: input.method,
                        amountMinor: requireMinorAmount(
                            input.amountMinor
                        ),
                        idempotencyKey: requireIdempotencyKey(
                            input.idempotencyKey
                        ),
                    },
                    signal,
                })
            );
        },

        async getStatus(publicId, signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    `${payments}/online/${requirePublicId(publicId)}/status`,
                    { signal }
                )
            );
        },

        async getHistory(options = {}, signal) {
            return unwrapPaymentPage(
                await call('GET', payments, {
                    params: paymentListParams(options),
                    signal,
                })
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

        async getRefunds(publicId, options = {}, signal) {
            return unwrapPaymentResponse(
                await call(
                    'GET',
                    `${payments}/online/${requirePublicId(publicId)}/refunds`,
                    {
                        params: paymentListParams(options),
                        signal,
                    }
                )
            );
        },

        checkoutUrl(payment) {
            if (
                payment?.method !== 'card' ||
                payment?.status !== 'pending'
            ) {
                return null;
            }

            return trustedCheckoutUrl(payment.checkoutUrl);
        },
    });
}