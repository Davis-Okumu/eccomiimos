import express from 'express';

import {
    WEBHOOK_LIMITS,
} from './webhook.constants.js';

import {
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

export function createCommunicationWebhookRouter({
    controller,
}) {
    if (typeof controller?.receiveWebhook !== 'function') {
        throw new TypeError('Webhook controller required.');
    }

    const router = express.Router();

    router.post(
        '/',
        function webhookActivationGuard(req, res, next) {
            try {
                assertWebhookActivationAllowed();
                return next();
            } catch {
                return res.status(503).json({
                    error: 'Webhook service unavailable.',
                });
            }
        },
        express.raw({
            type: 'application/json',
            limit: WEBHOOK_LIMITS.maximumPayloadBytes,
            inflate: false,
        }),
        controller.receiveWebhook,
    );

    return router;
}

export function getWebhookRouteCapabilities() {
    return Object.freeze({
        rawBodyParserPrepared: true,
        boundedRequestBody: true,
        compressedPayloadsAllowed: false,
        centralRouterMounted: false,
        publicEndpointEnabled: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
