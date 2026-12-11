import {
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

export function createWebhookController({ ingestion }) {
    if (typeof ingestion?.ingest !== 'function') {
        throw new TypeError('Webhook ingestion service required.');
    }

    async function receiveWebhook(req, res, next) {
        try {
            assertWebhookActivationAllowed();

            if (!Buffer.isBuffer(req.body)) {
                return res.status(400).json({
                    error: 'Invalid webhook request.',
                });
            }

            await ingestion.ingest({
                rawBody: req.body,
                headers: req.headers,
                requestUrl: req.originalUrl,
            });

            return res.status(204).end();
        } catch (error) {
            return next(error);
        }
    }

    return Object.freeze({ receiveWebhook });
}
