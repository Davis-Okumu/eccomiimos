import express, { Router } from 'express';
import cookieParser from 'cookie-parser';

import { config } from '../config/env.js';

import {
    createCorsMiddleware,
} from '../middleware/cors.middleware.js';

import {
    identifyInterface,
} from '../middleware/request-context.middleware.js';

import {
    preventCaching,
} from '../middleware/security.middleware.js';

import {
    requireTrustedOrigin,
} from '../middleware/origin.middleware.js';

import {
    requireAuthentication,
} from '../middleware/authentication.middleware.js';

import {
    requireFullyAuthenticated,
} from '../modules/auth/session.service.js';

import {
    requireCsrf,
} from '../middleware/csrf.middleware.js';

import {
    generalRateLimiter,
    webhookRateLimiter,
} from '../middleware/rate-limit.middleware.js';

import {
    validateModuleRegistration,
} from './module-registry.js';

export function createInterfaceRouter(
    apiInterface,
    {
        modules = [],
        authenticationRouter,
        authenticateSession,
    } = {},
) {
    const router = Router();

    const privateInterface = [
        'admin',
        'client',
    ].includes(apiInterface);

    router.use(identifyInterface(apiInterface));
    router.use(preventCaching);

    if (apiInterface === 'webhooks') {
        router.use(webhookRateLimiter);

        // Preserve request bytes for provider verification.
        // Provider-specific parsing belongs inside verified handlers.
        router.use(express.raw({
            type: '*/*',
            limit: config.security.requestBodyLimit,
        }));
    } else {
        router.use(createCorsMiddleware(apiInterface));
        router.use(generalRateLimiter);

        if (privateInterface) {
            router.use(cookieParser());
            router.use(requireTrustedOrigin(apiInterface));
        }

        router.use(express.json({
            limit: config.security.requestBodyLimit,
            strict: true,
            type: [
                'application/json',
                'application/*+json',
            ],
        }));

        router.use(express.urlencoded({
            extended: false,
            limit: config.security.requestBodyLimit,
            parameterLimit: 100,
        }));
    }

    if (privateInterface) {
        // Authentication endpoints must implement their own
        // session, CSRF and rate-limit requirements.
        if (authenticationRouter) {
            router.use('/auth', authenticationRouter);
        }

        if (authenticateSession) {
            router.use(authenticateSession);
        }

        // Fail closed until a real session resolver is installed.
        router.use(requireAuthentication(apiInterface));

        // Enforce all account-level restrictions before
        // allowing access to protected business modules.
        router.use(requireFullyAuthenticated);

        router.use(requireCsrf);
    }

    const mounted = new Set();

    for (const entry of modules) {
        const {
            name,
            router: moduleRouter,
        } = entry;

        validateModuleRegistration(
            name,
            apiInterface,
        );

        if (
            name === 'auth' ||
            mounted.has(name) ||
            typeof moduleRouter !== 'function'
        ) {
            throw new TypeError('Invalid or duplicate module router.');
        }

        if (
            apiInterface === 'webhooks' &&
            typeof entry.verifyProvider !== 'function'
        ) {
            throw new TypeError(
                'Webhook provider verification is required.',
            );
        }

        mounted.add(name);

        if (apiInterface === 'webhooks') {
            router.use(
                `/${name}`,
                entry.verifyProvider,
                moduleRouter,
            );
        } else {
            router.use(`/${name}`, moduleRouter);
        }
    }

    return router;
}
