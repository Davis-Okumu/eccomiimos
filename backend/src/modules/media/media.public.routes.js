import { Router } from 'express';

import {
    validateMediaPublicId,
} from './media.validation.js';

import {
    getPublicMedia,
} from './media.service.js';

export function createPublicMediaRouter() {
    const router = Router();

    router.get(
        '/:publicId/file',
        async (req, res) => {
            const publicId =
                validateMediaPublicId(
                    req.params.publicId,
                );

            const media = await getPublicMedia(
                publicId,
            );

            res.set({
                'Content-Type': media.mimeType,
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'no-store',
                'Cross-Origin-Resource-Policy':
                    'cross-origin',
            });

            return res.send(media.buffer);
        },
    );

    return router;
}