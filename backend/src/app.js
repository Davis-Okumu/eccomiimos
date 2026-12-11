import express from 'express';
import compression from 'compression';

import { config } from './config/env.js';
import { logger } from './config/logger.config.js';

import {
    requestIdMiddleware,
} from './middleware/request-id.middleware.js';

import {
    requestLoggerMiddleware,
} from './middleware/request-logger.middleware.js';

import {
    requestContextMiddleware,
} from './middleware/request-context.middleware.js';

import {
    securityMiddleware,
    permissionsPolicyMiddleware,
    preventCaching,
} from './middleware/security.middleware.js';

import {
    notFoundMiddleware,
} from './middleware/not-found.middleware.js';

import {
    createErrorMiddleware,
} from './middleware/error.middleware.js';

import healthRouter from './routes/health.routes.js';

import {
    createApiRouter,
} from './routes/index.js';

export function createApp({
    interfaces = {},
} = {}) {
    const app = express();

    app.disable('x-powered-by');
    app.disable('etag');

    app.set('query parser', 'simple');

    // One trusted proxy hop when explicitly enabled.
    // Deployment must prevent direct access to the origin.
    app.set(
        'trust proxy',
        config.app.trustProxy ? 1 : false,
    );

    app.use(requestIdMiddleware);
    app.use(requestContextMiddleware);
    app.use(requestLoggerMiddleware);

    app.use(securityMiddleware);
    app.use(permissionsPolicyMiddleware);
    app.use(preventCaching);

    app.use(compression({
        threshold: 1024,

        filter(req, res) {
            // Do not compress private responses that may
            // contain security tokens or confidential data.
            if (
                !req.originalUrl.startsWith(
                    `${config.app.apiPrefix}/public/`,
                )
            ) {
                return false;
            }

            return compression.filter(req, res);
        },
    }));

    app.use('/health', healthRouter);

    app.use(
        config.app.apiPrefix,
        createApiRouter(interfaces),
    );

    app.use(notFoundMiddleware);

    app.use(
        createErrorMiddleware({ logger }),
    );

    return app;
}

export default createApp;
