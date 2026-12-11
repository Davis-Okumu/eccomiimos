import { Router } from 'express';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    sensitiveOperationRateLimiter,
} from '../../middleware/rate-limit.middleware.js';

import {
    createNewsletterControllers,
} from './newsletter.controller.js';

import {
    newsletterSubscribeValidation,
    newsletterTokenValidation,
} from './newsletter.validation.js';

import {
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

function preventNewsletterCaching(req, res, next) {
    res.setHeader(
        'Cache-Control',
        'no-store, private, max-age=0',
    );

    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Referrer-Policy', 'no-referrer');

    return next();
}

function requireNewsletterActivation(req, res, next) {
    try {
        assertNewsletterActivationAllowed();
        return next();
    } catch {
        return res.status(503).json({
            success: false,
            error: {
                code: 'NEWSLETTER_UNAVAILABLE',
                message: 'Newsletter service is unavailable.',
            },
        });
    }
}

/**
 * Prepared public newsletter interface.
 *
 * Intended mount: /api/v1/newsletter
 *
 * Central mounting and activation are deferred.
 * Tokens are accepted exclusively through POST bodies.
 */
export function createPublicNewsletterRouter({
    secret,
    encryptionKey,
}) {
    const router = Router();

    const controllers = createNewsletterControllers({
        secret,
        encryptionKey,
    });

    router.use(preventNewsletterCaching);
    router.use(requireNewsletterActivation);

    router.post(
        '/subscribe',
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(newsletterSubscribeValidation),
        asyncHandler(controllers.subscribeController),
    );

    router.post(
        '/confirm',
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(newsletterTokenValidation),
        asyncHandler(controllers.confirmController),
    );

    router.post(
        '/unsubscribe',
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(newsletterTokenValidation),
        asyncHandler(controllers.unsubscribeController),
    );

    return router;
}

export default createPublicNewsletterRouter;
