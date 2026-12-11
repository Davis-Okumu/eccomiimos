import pinoHttp from 'pino-http';

import {
    logger,
    serializeLogError,
} from '../config/logger.config.js';

import {
    generateRequestId,
    REQUEST_ID_HEADER,
} from './request-id.middleware.js';

const SAFE_REQUEST_ID =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const HTTP_METHODS = new Set([
    'GET',
    'HEAD',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
    'CONNECT',
    'TRACE',
]);

function getSafeMethod(method) {
    return HTTP_METHODS.has(method)
        ? method
        : 'UNKNOWN';
}

export function serializeHttpRequest(req) {
    return {
        id:
            typeof req.id === 'string' &&
            SAFE_REQUEST_ID.test(req.id)
                ? req.id
                : undefined,

        method: getSafeMethod(req.method),
    };
}

export function serializeHttpResponse(res) {
    return {
        statusCode:
            Number.isInteger(res.statusCode)
                ? res.statusCode
                : undefined,
    };
}

export function getHttpLogLevel(req, res, error) {
    if (error || res.statusCode >= 500) {
        return 'error';
    }

    if (
        res.statusCode >= 400 ||
        res.writableFinished === false
    ) {
        return 'warn';
    }

    return 'info';
}

export function createRequestLoggerMiddleware({
    activeLogger = logger,
} = {}) {
    return pinoHttp({
        logger: activeLogger.child({
            component: 'http',
        }),

        autoLogging: true,

        wrapSerializers: false,

        quietReqLogger: true,

        quietResLogger: true,

        genReqId(req, res) {
            const requestId = generateRequestId();

            res.setHeader(
                REQUEST_ID_HEADER,
                requestId,
            );

            return requestId;
        },

        customAttributeKeys: {
            reqId: 'requestId',
            responseTime: 'durationMs',
        },

        serializers: {
            req: serializeHttpRequest,
            res: serializeHttpResponse,
            err: serializeLogError,
        },

        customLogLevel: getHttpLogLevel,

        customSuccessObject(req, res, loggable) {
            return {
                ...loggable,
                event:
                    res.writableFinished === false
                        ? 'http_request_aborted'
                        : 'http_request_completed',

                requestId: req.id,
                method: getSafeMethod(req.method),
                statusCode: res.statusCode,
            };
        },

        customErrorObject(req, res, error, loggable) {
            return {
                ...loggable,
                event: 'http_request_failed',
                requestId: req.id,
                method: getSafeMethod(req.method),
                statusCode: res.statusCode,
            };
        },

        customSuccessMessage(req, res) {
            return res.writableFinished === false
                ? 'HTTP request aborted.'
                : 'HTTP request completed.';
        },

        customErrorMessage() {
            return 'HTTP request failed.';
        },
    });
}

export const requestLoggerMiddleware =
    createRequestLoggerMiddleware();
