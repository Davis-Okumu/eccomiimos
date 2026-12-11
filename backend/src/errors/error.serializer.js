import { normalizeError } from './error.mapper.js';

const SERVER_MESSAGES = Object.freeze({
    500: 'An unexpected error occurred. Please try again later.',
    502: 'An external service could not complete the request.',
    503: 'The service is temporarily unavailable.',
    504: 'The request timed out. Please try again later.',
});

const SERVER_CODES = Object.freeze({
    500: 'INTERNAL_SERVER_ERROR',
    502: 'BAD_GATEWAY',
    503: 'SERVICE_UNAVAILABLE',
    504: 'GATEWAY_TIMEOUT',
});

const SAFE_IDENTIFIER = /^[A-Za-z0-9_.:-]{1,128}$/;

function sanitizeDetails(details) {
    if (!Array.isArray(details)) {
        return undefined;
    }

    return details.slice(0, 100).map((issue) => ({
        field:
            typeof issue?.field === 'string' &&
            /^[A-Za-z0-9_.-]{1,160}$/.test(issue.field)
                ? issue.field
                : 'request',

        code:
            typeof issue?.code === 'string' &&
            /^[A-Z0-9_]{1,80}$/.test(issue.code)
                ? issue.code
                : 'INVALID_VALUE',
    }));
}

export function serializeError(error, {
    requestId,
    timestamp = new Date().toISOString(),
} = {}) {
    const normalized = normalizeError(error);

    const statusCode = normalized.statusCode;

    const expose =
        normalized.expose === true &&
        statusCode < 500;

    const response = {
        success: false,
        error: {
            code: expose
                ? normalized.code
                : SERVER_CODES[statusCode] ??
                    'REQUEST_FAILED',

            message: expose
                ? normalized.message
                : SERVER_MESSAGES[statusCode] ??
                    'The request could not be completed.',
        },
        timestamp,
    };

    if (
        typeof requestId === 'string' &&
        SAFE_IDENTIFIER.test(requestId)
    ) {
        response.requestId = requestId;
    }

    if (expose) {
        const details = sanitizeDetails(
            normalized.details,
        );

        if (details?.length) {
            response.error.details = details;
        }
    }

    return response;
}

export function createErrorLogMetadata(error, {
    requestId,
    method,
} = {}) {
    const normalized = normalizeError(error);

    const metadata = {
        event: 'request_failed',
        errorCode: normalized.code,
        statusCode: normalized.statusCode,
        operational: normalized.isOperational,
    };

    if (
        typeof requestId === 'string' &&
        SAFE_IDENTIFIER.test(requestId)
    ) {
        metadata.requestId = requestId;
    }

    if (
        typeof method === 'string' &&
        /^[A-Z]{3,10}$/.test(method)
    ) {
        metadata.method = method;
    }

    return metadata;
}
