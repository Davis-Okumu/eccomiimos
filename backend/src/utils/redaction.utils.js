import {
    AUDIT_SENSITIVE_FIELDS,
} from '../constants/audit.constants.js';

const REDACTED = '[REDACTED]';

function normalizeFieldName(value) {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
}

const sensitiveFields = new Set([
    ...AUDIT_SENSITIVE_FIELDS,
    'accessToken',
    'refreshToken',
    'sessionToken',
    'privateKey',
    'clientSecret',
    'databasePassword',
    'dbPassword',
    'otp',
    'verificationCode',
    'resetToken',
    'authorizationCode',
    'pin',
    'cvv',
    'cardNumber',
    'nationalId',
    'identityNumber',
    'credentials',
].map(normalizeFieldName));

export function isSensitiveField(name) {
    if (typeof name !== 'string') {
        return false;
    }

    const normalized = normalizeFieldName(name);

    return (
        sensitiveFields.has(normalized) ||
        /(?:password|secret|token|pepper|privatekey|apikey|passkey|encryptionkey)$/
            .test(normalized)
    );
}

export function redactSensitiveData(
    value,
    {
        maxDepth = 10,
        maxEntries = 200,
        maxStringLength = 4096,
    } = {},
) {
    if (
        !Number.isSafeInteger(maxDepth) ||
        maxDepth < 0 ||
        maxDepth > 50 ||
        !Number.isSafeInteger(maxEntries) ||
        maxEntries < 1 ||
        !Number.isSafeInteger(maxStringLength) ||
        maxStringLength < 1
    ) {
        throw new RangeError('Invalid redaction limits.');
    }

    const seen = new WeakSet();

    function visit(current, depth) {
        if (depth > maxDepth) {
            return '[DEPTH_LIMIT]';
        }

        if (typeof current === 'string') {
            return current.length > maxStringLength
                ? current.slice(0, maxStringLength) + '[TRUNCATED]'
                : current;
        }

        if (typeof current === 'bigint') {
            return current.toString();
        }

        if (
            typeof current === 'function' ||
            typeof current === 'symbol'
        ) {
            return '[UNSUPPORTED]';
        }

        if (
            current === null ||
            typeof current !== 'object'
        ) {
            return current;
        }

        if (seen.has(current)) {
            return '[CIRCULAR]';
        }

        seen.add(current);

        if (Buffer.isBuffer(current)) {
            return '[BINARY_DATA]';
        }

        if (current instanceof Date) {
            return Number.isFinite(current.getTime())
                ? current.toISOString()
                : '[INVALID_DATE]';
        }

        if (current instanceof Error) {
            return {
                name: current.name,
                message: '[ERROR_MESSAGE_OMITTED]',
            };
        }

        if (Array.isArray(current)) {
            return current
                .slice(0, maxEntries)
                .map((item) => visit(item, depth + 1));
        }

        const prototype = Object.getPrototypeOf(current);

        if (
            prototype !== Object.prototype &&
            prototype !== null
        ) {
            return '[UNSUPPORTED_OBJECT]';
        }

        const result = Object.create(null);

        for (const key of Object.keys(current).slice(
            0,
            maxEntries,
        )) {
            if (
                key === '__proto__' ||
                key === 'constructor' ||
                key === 'prototype'
            ) {
                continue;
            }

            if (isSensitiveField(key)) {
                result[key] = REDACTED;
                continue;
            }

            const descriptor =
                Object.getOwnPropertyDescriptor(current, key);

            result[key] = Object.hasOwn(descriptor, 'value')
                ? visit(descriptor.value, depth + 1)
                : '[ACCESSOR_OMITTED]';
        }

        return result;
    }

    return visit(value, 0);
}
