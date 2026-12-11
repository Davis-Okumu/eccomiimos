import {
    normalizeError,
} from '../errors/error.mapper.js';

import {
    serializeError,
    createErrorLogMetadata,
} from '../errors/error.serializer.js';

export function createErrorMiddleware({
    logger = undefined,
} = {}) {
    return function errorMiddleware(error, req, res, next) {
        if (res.headersSent) {
            return next(error);
        }

        const normalized = normalizeError(error);

        const requestId =
            typeof req.id === 'string'
                ? req.id
                : undefined;

        const metadata = createErrorLogMetadata(
            normalized,
            {
                requestId,
                method: req.method,
            },
        );

        const activeLogger = req.log ?? logger;

        try {
            if (normalized.statusCode >= 500) {
                activeLogger?.error?.(
                    metadata,
                    'API request failed.',
                );
            } else {
                activeLogger?.warn?.(
                    metadata,
                    'API request rejected.',
                );
            }
        } catch {
            // Logging failures must not expose request data
            // or prevent a safe HTTP error response.
        }

        res.setHeader('Cache-Control', 'no-store');

        if (
            [429, 503].includes(normalized.statusCode) &&
            Number.isSafeInteger(normalized.retryAfter)
        ) {
            res.setHeader(
                'Retry-After',
                String(normalized.retryAfter),
            );
        }

        return res
            .status(normalized.statusCode)
            .json(
                serializeError(normalized, {
                    requestId,
                }),
            );
    };
}

export const errorMiddleware = createErrorMiddleware();
