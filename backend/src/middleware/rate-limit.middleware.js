import { rateLimit } from 'express-rate-limit';

import { config } from '../config/env.js';

import {
    RateLimitError,
} from '../errors/index.js';

const passThrough = (req, res, next) => next();

export function createRateLimiter({
    windowMs,
    limit,
    store,
    skipSuccessfulRequests = false,
}) {
    if (!config.rateLimit.enabled) {
        return passThrough;
    }

    return rateLimit({
        windowMs,
        limit,
        ...(store ? { store } : {}),

        standardHeaders: 'draft-8',
        legacyHeaders: false,
        passOnStoreError: false,
        skipSuccessfulRequests,

        handler(req, res, next) {
            const reset = req.rateLimit?.resetTime;

            const seconds = reset instanceof Date
                ? Math.ceil((reset.getTime() - Date.now()) / 1000)
                : Math.ceil(windowMs / 1000);

            next(new RateLimitError(
                Math.min(86400, Math.max(1, seconds)),
            ));
        },
    });
}

export const generalRateLimiter = createRateLimiter(
    config.rateLimit.general,
);

export const authenticationRateLimiter = createRateLimiter(
    config.rateLimit.authentication,
);

export const publicFormRateLimiter = createRateLimiter(
    config.rateLimit.publicForms,
);

export const uploadRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 30,
});

export const sensitiveOperationRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
});

export const webhookRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 300,
});
