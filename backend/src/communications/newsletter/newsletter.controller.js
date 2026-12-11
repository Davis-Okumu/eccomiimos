import {
    createNewsletterService,
} from './newsletter.service.js';

const GENERIC_RESPONSE = Object.freeze({
    success: true,
    data: Object.freeze({
        accepted: true,
    }),
});

function assertAccepted(result) {
    if (result?.accepted !== true) {
        throw new Error(
            'Newsletter operation did not complete.',
        );
    }
}

function preventCaching(res) {
    res.setHeader(
        'Cache-Control',
        'no-store, private, max-age=0',
    );

    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Referrer-Policy', 'no-referrer');
}

export function createNewsletterControllers({
    secret,
    encryptionKey,
}) {
    const service = createNewsletterService({
        secret,
        encryptionKey,
    });

    async function subscribeController(req, res) {
        preventCaching(res);

        const result = await service.subscribe(
            req.validated.body,
        );

        assertAccepted(result);

        return res.status(202).json(GENERIC_RESPONSE);
    }

    async function confirmController(req, res) {
        preventCaching(res);

        const result = await service.confirm(
            req.validated.body.token,
        );

        assertAccepted(result);

        return res.status(200).json(GENERIC_RESPONSE);
    }

    async function unsubscribeController(req, res) {
        preventCaching(res);

        const result = await service.unsubscribe(
            req.validated.body.token,
        );

        assertAccepted(result);

        return res.status(200).json(GENERIC_RESPONSE);
    }

    return Object.freeze({
        subscribeController,
        confirmController,
        unsubscribeController,
    });
}
