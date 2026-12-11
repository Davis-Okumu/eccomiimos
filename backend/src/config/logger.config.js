import pino from 'pino';

import {
    config,
    isDevelopment,
} from './env.js';

export const LOG_LEVELS = Object.freeze([
    'trace',
    'debug',
    'info',
    'warn',
    'error',
    'fatal',
    'silent',
]);

export const LOG_REDACTION_PATHS = Object.freeze([
    'password',
    'passwordHash',
    'password_hash',
    'token',
    'accessToken',
    'refreshToken',
    'sessionToken',
    'resetToken',
    'secret',
    'apiKey',
    'authorization',
    'cookie',
    'credentials',
    'connectionString',
    'privateKey',
    'encryptionKey',
    'recoveryCode',
    'mfaSecret',
    'csrfToken',
    'consumerSecret',
    'passkey',
    'sql',
    'sqlMessage',

    '*.password',
    '*.passwordHash',
    '*.password_hash',
    '*.token',
    '*.accessToken',
    '*.refreshToken',
    '*.secret',
    '*.apiKey',
    '*.authorization',
    '*.cookie',
    '*.credentials',
    '*.privateKey',
    '*.encryptionKey',
    '*.recoveryCode',
    '*.mfaSecret',
    '*.csrfToken',
    '*.consumerSecret',
    '*.passkey',
    '*.sql',
    '*.sqlMessage',

    'req.headers',
    'req.body',
    'req.query',
    'req.url',
    'req.originalUrl',
    'req.cookies',
    'req.signedCookies',
    'req.files',
    'req.raw',

    'request.headers',
    'request.body',
    'request.query',
    'request.url',
    'request.originalUrl',
    'request.cookies',

    'res.headers',
    'res.body',
    'res.raw',

    'response.headers',
    'response.body',

    'err.message',
    'err.stack',
    'err.cause',
    'err.sql',
    'err.sqlMessage',

    'error.message',
    'error.stack',
    'error.cause',
    'error.sql',
    'error.sqlMessage',
]);

const SAFE_ERROR_CODE =
    /^[A-Z][A-Z0-9_]{1,79}$/;

const SAFE_ERROR_NAME =
    /^[A-Za-z][A-Za-z0-9_]{0,79}$/;

export function serializeLogError(error) {
    if (!error || typeof error !== 'object') {
        return {
            type: 'UnknownError',
        };
    }

    const result = {
        type:
            typeof error.name === 'string' &&
            SAFE_ERROR_NAME.test(error.name)
                ? error.name
                : 'Error',
    };

    if (
        typeof error.code === 'string' &&
        SAFE_ERROR_CODE.test(error.code)
    ) {
        result.code = error.code;
    }

    if (
        Number.isInteger(error.statusCode) &&
        error.statusCode >= 400 &&
        error.statusCode <= 599
    ) {
        result.statusCode = error.statusCode;
    }

    if (typeof error.isOperational === 'boolean') {
        result.operational = error.isOperational;
    }

    return result;
}

export function createLoggerOptions() {
    const level = config.logging.level;

    if (!LOG_LEVELS.includes(level)) {
        throw new TypeError('Unsupported logging level.');
    }

    const options = {
        level,

        base: {
            service: config.app.name,
            version: config.app.version,
            environment: config.app.environment,
            pid: process.pid,
        },

        timestamp: pino.stdTimeFunctions.isoTime,

        formatters: {
            level(label) {
                return {
                    level: label,
                };
            },
        },

        redact: {
            paths: [...LOG_REDACTION_PATHS],
            censor: '[REDACTED]',
        },

        serializers: {
            err: serializeLogError,
            error: serializeLogError,
        },
    };

    if (isDevelopment && config.logging.pretty) {
        options.transport = {
            target: 'pino-pretty',

            options: {
                colorize: true,
                translateTime: 'SYS:standard',
                singleLine: true,
                ignore: 'pid,hostname',
            },
        };
    }

    return options;
}

export const logger = pino(createLoggerOptions());

export default logger;
