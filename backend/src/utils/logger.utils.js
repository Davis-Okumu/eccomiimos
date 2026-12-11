import {
    logger,
    serializeLogError,
} from '../config/logger.config.js';

import {
    redactSensitiveData,
} from './redaction.utils.js';

const SAFE_COMPONENT =
    /^[a-z][a-z0-9_.-]{0,79}$/;

const SAFE_EVENT =
    /^[a-z][a-z0-9_.-]{0,119}$/;

const SAFE_REQUEST_ID =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const SUPPORTED_LEVELS = new Set([
    'trace',
    'debug',
    'info',
    'warn',
    'error',
    'fatal',
]);

const RESERVED_METADATA_KEYS = new Set([
    'level',
    'time',
    'msg',
    'service',
    'version',
    'environment',
    'pid',
    'hostname',
    'component',
    'event',
    'requestId',
    'req',
    'res',
    'err',
    'error',
    '__proto__',
    'constructor',
    'prototype',
]);

export function createComponentLogger(component) {
    if (
        typeof component !== 'string' ||
        !SAFE_COMPONENT.test(component)
    ) {
        throw new TypeError('Invalid logger component.');
    }

    return logger.child({
        component,
    });
}

export function createRequestLogger(
    requestId,
    component = 'http',
) {
    if (
        typeof requestId !== 'string' ||
        !SAFE_REQUEST_ID.test(requestId)
    ) {
        throw new TypeError('Invalid request identifier.');
    }

    return createComponentLogger(component).child({
        requestId,
    });
}

export function sanitizeLogMetadata(metadata = {}) {
    if (
        !metadata ||
        typeof metadata !== 'object' ||
        Array.isArray(metadata)
    ) {
        return {};
    }

    const sanitized = redactSensitiveData(metadata);

    if (
        !sanitized ||
        typeof sanitized !== 'object' ||
        Array.isArray(sanitized)
    ) {
        return {};
    }

    const result = Object.create(null);

    for (const [key, value] of Object.entries(sanitized)) {
        if (!RESERVED_METADATA_KEYS.has(key)) {
            result[key] = value;
        }
    }

    return result;
}

export function logEvent(
    activeLogger,
    level,
    event,
    metadata = {},
) {
    if (!SUPPORTED_LEVELS.has(level)) {
        throw new TypeError('Unsupported event logging level.');
    }

    if (
        typeof event !== 'string' ||
        !SAFE_EVENT.test(event)
    ) {
        throw new TypeError('Invalid log event.');
    }

    if (
        !activeLogger ||
        typeof activeLogger[level] !== 'function'
    ) {
        throw new TypeError('Invalid logger instance.');
    }

    activeLogger[level](
        {
            event,
            metadata: sanitizeLogMetadata(metadata),
        },
        event,
    );
}

export function logErrorEvent(
    activeLogger,
    event,
    error,
    metadata = {},
) {
    if (
        typeof event !== 'string' ||
        !SAFE_EVENT.test(event)
    ) {
        throw new TypeError('Invalid error log event.');
    }

    if (
        !activeLogger ||
        typeof activeLogger.error !== 'function'
    ) {
        throw new TypeError('Invalid logger instance.');
    }

    activeLogger.error(
        {
            event,
            errorInfo: serializeLogError(error),
            metadata: sanitizeLogMetadata(metadata),
        },
        event,
    );
}
