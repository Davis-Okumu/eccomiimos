import { Router } from 'express';

import {
    getPaymentOperationsApplication,
} from './online-payment-operational.application.js';

const MAX_BODY_BYTES = 262144;

function failure(res, status, code) {
    return res.status(status).json({
        received: false,
        code,
    });
}

export function createPaymentWebhookMiddleware({
    resolveOperations = getPaymentOperationsApplication,
} = {}) {
    return async function verifyPaymentProvider(
        req,
        res,
        next,
    ) {
        const provider = req.path;

        if (!['/paystack', '/mpesa'].includes(provider)) {
            return failure(
                res,
                404,
                'PAYMENT_WEBHOOK_NOT_FOUND',
            );
        }

        if (req.method !== 'POST') {
            res.set('Allow', 'POST');

            return failure(
                res,
                405,
                'METHOD_NOT_ALLOWED',
            );
        }

        const application = resolveOperations();

        if (
            !application?.ready ||
            !application.webhook
        ) {
            return failure(
                res,
                503,
                'PAYMENT_WEBHOOK_UNAVAILABLE',
            );
        }

        const contentType = String(
            req.get('content-type') ?? '',
        )
            .split(';')[0]
            .trim()
            .toLowerCase();

        const encoding = String(
            req.get('content-encoding') ?? '',
        ).toLowerCase();

        if (
            contentType !== 'application/json' ||
            (encoding && encoding !== 'identity')
        ) {
            return failure(
                res,
                415,
                'UNSUPPORTED_WEBHOOK_CONTENT',
            );
        }

        if (
            !Buffer.isBuffer(req.body) ||
            req.body.length === 0 ||
            req.body.length > MAX_BODY_BYTES
        ) {
            return failure(
                res,
                400,
                'INVALID_WEBHOOK_BODY',
            );
        }

        try {
            let result;

            if (provider === '/paystack') {
                const modern = req.get(
                    'paystack-signature',
                );

                const legacy = req.get(
                    'x-paystack-signature',
                );

                const signature =
                    modern !== undefined
                        ? { signingHeader: modern }
                        : legacy;

                result =
                    await application.webhook.receivePaystack({
                        rawBody: req.body,
                        signature,
                    });
            } else {
                // This is correlation and durable receipt,
                // not proof of successful mobile settlement.
                result =
                    await application.webhook.receiveMpesa({
                        rawBody: req.body,
                    });
            }

            if (result?.accepted !== true) {
                return failure(
                    res,
                    503,
                    'WEBHOOK_RECEIPT_NOT_CONFIRMED',
                );
            }

            res.locals.paymentWebhookAccepted = true;

            return next();
        } catch (error) {
            if (
                error?.message ===
                    'Invalid webhook authentication.'
            ) {
                return failure(
                    res,
                    401,
                    'INVALID_WEBHOOK_AUTHENTICATION',
                );
            }

            const invalidPayload = new Set([
                'Invalid webhook payload.',
                'Invalid webhook reference.',
                'Invalid mobile payment callback.',
                'Invalid M-Pesa callback.',
                'Invalid callback references.',
                'Invalid callback result.',
                'Invalid callback metadata.',
                'Invalid callback metadata item.',
                'Invalid M-Pesa receipt reference.',
            ]);

            if (invalidPayload.has(error?.message)) {
                return failure(
                    res,
                    400,
                    'INVALID_WEBHOOK_PAYLOAD',
                );
            }

            // No raw errors, credentials, request bodies,
            // provider references or payment details are returned.
            return failure(
                res,
                503,
                'PAYMENT_WEBHOOK_PROCESSING_UNAVAILABLE',
            );
        }
    };
}

export function createPaymentWebhookRegistration() {
    const router = Router();

    router.post(
        ['/paystack', '/mpesa'],
        (req, res) => {
            if (
                res.locals.paymentWebhookAccepted !== true
            ) {
                return failure(
                    res,
                    503,
                    'WEBHOOK_RECEIPT_NOT_CONFIRMED',
                );
            }

            return res.status(200).json({
                received: true,
            });
        },
    );

    return {
        name: 'payments',
        verifyProvider:
            createPaymentWebhookMiddleware(),
        router,
    };
}