import {
    WEBHOOK_EVENT_TYPE,
    WEBHOOK_LIMITS,
} from './webhook.constants.js';

export function assertWebhookRecord(value, allowedKeys) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError('Invalid webhook record.');
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError('Invalid webhook record prototype.');
    }

    for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(
            value,
            key,
        );

        if (
            typeof key !== 'string' ||
            !allowedKeys.includes(key) ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError('Unexpected webhook property.');
        }
    }

    return value;
}

export function assertWebhookIdentifier(value, maximum = 255) {
    if (
        typeof value !== 'string' ||
        value.length < 1 ||
        value.length > maximum ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:@+/-]*$/.test(value)
    ) {
        throw new TypeError('Invalid webhook identifier.');
    }

    return value;
}

export function normalizeWebhookAccount(input) {
    assertWebhookRecord(input, [
        'provider',
        'providerAccountKey',
        'channel',
    ]);

    if (!['email', 'sms'].includes(input.channel)) {
        throw new TypeError('Invalid webhook channel.');
    }

    return Object.freeze({
        provider: assertWebhookIdentifier(
            input.provider,
            WEBHOOK_LIMITS.maximumAccountKeyLength,
        ),
        providerAccountKey: assertWebhookIdentifier(
            input.providerAccountKey,
            WEBHOOK_LIMITS.maximumAccountKeyLength,
        ),
        channel: input.channel,
    });
}

export function assertWebhookEventType(value) {
    if (!Object.values(WEBHOOK_EVENT_TYPE).includes(value)) {
        throw new TypeError('Unsupported webhook event type.');
    }

    return value;
}

export function copyWebhookPayload(value) {
    if (
        !Buffer.isBuffer(value) ||
        value.length === 0 ||
        value.length > WEBHOOK_LIMITS.maximumPayloadBytes
    ) {
        throw new TypeError('Invalid webhook payload.');
    }

    return Buffer.from(value);
}

export function normalizeWebhookHeaders(value) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError('Invalid webhook headers.');
    }

    const keys = Reflect.ownKeys(value);

    if (keys.length > WEBHOOK_LIMITS.maximumHeaders) {
        throw new TypeError('Too many webhook headers.');
    }

    const result = Object.create(null);

    for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(
            value,
            key,
        );

        if (
            typeof key !== 'string' ||
            !/^[a-zA-Z0-9-]+$/.test(key) ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value') ||
            typeof descriptor.value !== 'string' ||
            descriptor.value.length >
                WEBHOOK_LIMITS.maximumHeaderLength ||
            /[\r\n\0]/.test(descriptor.value)
        ) {
            throw new TypeError('Invalid webhook header.');
        }

        const normalizedKey = key.toLowerCase();

        if (Object.hasOwn(result, normalizedKey)) {
            throw new TypeError('Duplicate webhook header.');
        }

        result[normalizedKey] = descriptor.value;
    }

    return Object.freeze(result);
}

export function normalizeWebhookTimestamp(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
    ) {
        throw new TypeError('Invalid webhook timestamp.');
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw new TypeError('Invalid webhook timestamp.');
    }

    const canonical = value.includes('.')
        ? value
        : value.replace('Z', '.000Z');

    if (date.toISOString() !== canonical) {
        throw new TypeError('Noncanonical webhook timestamp.');
    }

    return date.toISOString();
}

export function assertFreshWebhookTimestamp(
    value,
    now = Date.now(),
) {
    const normalized = normalizeWebhookTimestamp(value);

    if (
        !Number.isSafeInteger(now) ||
        Math.abs(now - Date.parse(normalized)) >
            WEBHOOK_LIMITS.maximumClockSkewSeconds * 1000
    ) {
        throw new Error('Webhook timestamp outside permitted window.');
    }

    return normalized;
}

export function assertWebhookFingerprint(value) {
    if (
        typeof value !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value)
    ) {
        throw new TypeError('Invalid webhook fingerprint.');
    }

    return value;
}

export function assertWebhookActivationAllowed() {
    throw new Error('Webhook activation is locked.');
}
