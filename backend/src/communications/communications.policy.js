import {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_MESSAGE_STATUS,
    COMMUNICATION_TEMPLATE_TYPE,
    COMMUNICATION_FAILURE_CODE,
    COMMUNICATION_LIMITS,
    SUPPORTED_COMMUNICATION_CHANNELS,
} from './communications.constants.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const PROVIDER_PATTERN = /^[a-z][a-z0-9_-]{0,49}$/;
const TEMPLATE_PATTERN = /^[a-z][a-z0-9_.-]{0,99}$/;

export function assertPlainRecord(value, allowedKeys = undefined) {
    if (
        value === null ||
        typeof value !== 'object' ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    ) {
        throw new TypeError('Expected a plain record.');
    }

    for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);

        if (
            typeof key !== 'string' ||
            ['__proto__', 'prototype', 'constructor'].includes(key) ||
            !descriptor.enumerable ||
            !Object.hasOwn(descriptor, 'value') ||
            (allowedKeys && !allowedKeys.includes(key))
        ) {
            throw new TypeError('Invalid record property.');
        }
    }

    return value;
}

export function assertCommunicationChannel(value) {
    if (!SUPPORTED_COMMUNICATION_CHANNELS.includes(value)) {
        throw new TypeError('Unsupported communication channel.');
    }

    return value;
}

export function assertCommunicationStatus(value) {
    if (!Object.values(COMMUNICATION_MESSAGE_STATUS).includes(value)) {
        throw new TypeError('Invalid communication status.');
    }

    return value;
}

export function assertCommunicationMessageType(value) {
    if (!Object.values(COMMUNICATION_TEMPLATE_TYPE).includes(value)) {
        throw new TypeError('Invalid communication message type.');
    }

    return value;
}

export function assertCommunicationFailureCode(value) {
    if (!Object.values(COMMUNICATION_FAILURE_CODE).includes(value)) {
        throw new TypeError('Invalid communication failure code.');
    }

    return value;
}

export function assertCommunicationPublicId(value) {
    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value) ||
        value === '00000000-0000-0000-0000-000000000000'
    ) {
        throw new TypeError('Invalid communication identifier.');
    }

    return value;
}

export function assertProviderName(value) {
    if (
        typeof value !== 'string' ||
        !PROVIDER_PATTERN.test(value)
    ) {
        throw new TypeError('Invalid communication provider.');
    }

    return value;
}

export function assertTemplateCode(value) {
    if (
        typeof value !== 'string' ||
        !TEMPLATE_PATTERN.test(value)
    ) {
        throw new TypeError('Invalid communication template code.');
    }

    return value;
}

export function normalizeCommunicationDatabaseId(value) {
    if (typeof value === 'bigint') {
        value = value.toString();
    } else if (typeof value === 'number') {
        if (!Number.isSafeInteger(value)) {
            throw new TypeError('Invalid database identifier.');
        }

        value = String(value);
    }

    if (
        typeof value !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(value) ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError('Invalid database identifier.');
    }

    return value;
}

export function normalizeCommunicationRecipient(channel, value) {
    assertCommunicationChannel(channel);

    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > COMMUNICATION_LIMITS.recipientLength ||
        /[\u0000-\u001f\u007f]/.test(value)
    ) {
        throw new TypeError('Invalid communication recipient.');
    }

    if (channel === COMMUNICATION_CHANNEL.EMAIL) {
        const email = value.trim();
        const parts = email.split('@');

        if (
            parts.length !== 2 ||
            parts[0].length > 64 ||
            !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(parts[0]) ||
            parts[0].startsWith('.') ||
            parts[0].endsWith('.') ||
            parts[0].includes('..') ||
            !/^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(parts[1])
        ) {
            throw new TypeError('Invalid email recipient.');
        }

        return `${parts[0]}@${parts[1].toLowerCase()}`;
    }

    if (channel === COMMUNICATION_CHANNEL.SMS) {
        if (!/^\+[1-9][0-9]{7,14}$/.test(value)) {
            throw new TypeError('SMS recipient must use E.164 format.');
        }

        return value;
    }

    if (!/^(admin|client):[1-9][0-9]{0,19}$/.test(value)) {
        throw new TypeError('Invalid in-app recipient.');
    }

    const [actorType, actorId] = value.split(':');

    return `${actorType}:${normalizeCommunicationDatabaseId(actorId)}`;
}

export function assertCommunicationInteger(value, minimum, maximum) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new TypeError('Communication integer outside allowed range.');
    }

    return value;
}

export function normalizeCommunicationDate(value) {
    if (
        !(value instanceof Date) ||
        !Number.isFinite(value.getTime()) ||
        value.getUTCFullYear() < 1000 ||
        value.getUTCFullYear() > 9999
    ) {
        throw new TypeError('Invalid communication date.');
    }

    return new Date(value.getTime());
}

export function assertCommunicationSubject(value) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > COMMUNICATION_LIMITS.subjectLength ||
        /[\u0000-\u001f\u007f]/.test(value)
    ) {
        throw new TypeError('Invalid communication subject.');
    }

    return value;
}

export function assertCommunicationBody(channel, value) {
    assertCommunicationChannel(channel);

    if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        Buffer.byteLength(value, 'utf8') > COMMUNICATION_LIMITS.bodyBytes ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    ) {
        throw new TypeError('Invalid communication body.');
    }

    if (
        channel === COMMUNICATION_CHANNEL.SMS &&
        Array.from(value).length > COMMUNICATION_LIMITS.smsCharacters
    ) {
        throw new TypeError('SMS body exceeds the application limit.');
    }

    return value;
}

export function calculateCommunicationRetryDelay({
    attemptNumber,
    initialDelayMs,
    maximumDelayMs,
}) {
    assertCommunicationInteger(
        attemptNumber,
        1,
        COMMUNICATION_LIMITS.maxAttempts,
    );

    assertCommunicationInteger(
        initialDelayMs,
        COMMUNICATION_LIMITS.minimumRetryDelayMs,
        COMMUNICATION_LIMITS.maximumRetryDelayMs,
    );

    assertCommunicationInteger(
        maximumDelayMs,
        initialDelayMs,
        COMMUNICATION_LIMITS.maximumRetryDelayMs,
    );

    return Math.min(
        maximumDelayMs,
        initialDelayMs * (2 ** (attemptNumber - 1)),
    );
}

const TRANSITIONS = Object.freeze({
    draft: Object.freeze(['pending', 'cancelled']),
    pending: Object.freeze(['queued', 'processing', 'cancelled', 'failed']),
    queued: Object.freeze(['processing', 'cancelled', 'failed']),
    processing: Object.freeze(['sent', 'delivered', 'failed', 'pending']),
    sent: Object.freeze(['delivered', 'failed']),
    delivered: Object.freeze([]),
    failed: Object.freeze([]),
    cancelled: Object.freeze([]),
    received: Object.freeze([]),
});

export function assertCommunicationStatusTransition(from, to) {
    assertCommunicationStatus(from);
    assertCommunicationStatus(to);

    if (!TRANSITIONS[from]?.includes(to)) {
        throw new TypeError('Invalid communication status transition.');
    }

    return to;
}
