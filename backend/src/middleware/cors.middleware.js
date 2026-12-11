import cors from 'cors';

import { config } from '../config/env.js';

import {
    AuthorizationError,
} from '../errors/index.js';

import {
    ALLOWED_REQUEST_HEADERS,
    EXPOSED_RESPONSE_HEADERS,
    getInterfaceOrigins,
} from '../config/security.config.js';

export function createCorsMiddleware(apiInterface) {
    const allowedOrigins = new Set(
        getInterfaceOrigins(apiInterface),
    );

    return cors({
        origin(origin, callback) {
            if (!origin) {
                return callback(null, false);
            }

            if (!allowedOrigins.has(origin)) {
                return callback(new AuthorizationError());
            }

            return callback(null, true);
        },

        credentials:
            apiInterface !== 'webhooks' &&
            config.cors.credentials,

        methods: [
            'GET',
            'HEAD',
            'POST',
            'PUT',
            'PATCH',
            'DELETE',
            'OPTIONS',
        ],

        allowedHeaders: [
            ...ALLOWED_REQUEST_HEADERS,
        ],

        exposedHeaders: [
            ...EXPOSED_RESPONSE_HEADERS,
        ],

        maxAge: 600,
        optionsSuccessStatus: 204,
    });
}
