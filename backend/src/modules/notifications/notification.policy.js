import {
    NOTIFICATION_CHANNEL,
    NOTIFICATION_TYPE,
} from '../../constants/notification.constants.js';

const TYPES = new Set(Object.values(NOTIFICATION_TYPE));
const CHANNELS = new Set(Object.values(NOTIFICATION_CHANNEL));

const UINT64_MAX = 18446744073709551615n;

export const NOTIFICATION_LIMITS = Object.freeze({
    defaultPageSize: 25,
    maximumPageSize: 100,
    titleLength: 255,
    bodyLength: 10000,
    targetPathLength: 500,
});

export function normalizeNotificationDatabaseId(value) {
    let normalized;

    if (typeof value === 'bigint') {
        normalized = value.toString();
    } else if (
        typeof value === 'number' &&
        Number.isSafeInteger(value)
    ) {
        normalized = String(value);
    } else if (typeof value === 'string') {
        normalized = value;
    } else {
        throw new TypeError('Invalid notification database identifier.');
    }

    if (
        !/^[1-9][0-9]{0,19}$/.test(normalized) ||
        BigInt(normalized) > UINT64_MAX
    ) {
        throw new TypeError('Invalid notification database identifier.');
    }

    return normalized;
}

export function assertNotificationPublicId(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) ||
        value === '00000000-0000-0000-0000-000000000000'
    ) {
        throw new TypeError('Invalid notification identifier.');
    }

    return value;
}

export function normalizeNotificationOwner(owner) {
    if (
        !owner ||
        !['admin', 'client'].includes(owner.actorType)
    ) {
        throw new TypeError('Invalid notification owner.');
    }

    return Object.freeze({
        actorType: owner.actorType,
        actorId: normalizeNotificationDatabaseId(owner.actorId),
    });
}

export function getNotificationOwnerColumn(actorType) {
    if (actorType === 'admin') {
        return 'administrator_id';
    }

    if (actorType === 'client') {
        return 'client_id';
    }

    throw new TypeError('Unsupported notification owner.');
}

export function assertNotificationType(value) {
    if (!TYPES.has(value)) {
        throw new TypeError('Unsupported notification type.');
    }

    return value;
}

export function assertNotificationChannel(value) {
    if (!CHANNELS.has(value)) {
        throw new TypeError('Unsupported notification channel.');
    }

    return value;
}

export function normalizeNotificationLimit(
    value = NOTIFICATION_LIMITS.defaultPageSize,
) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > NOTIFICATION_LIMITS.maximumPageSize
    ) {
        throw new TypeError('Invalid notification page size.');
    }

    return value;
}

export function normalizeNotificationText(value, maximumLength) {
    if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        Array.from(value).length > maximumLength ||
        value.includes('\u0000')
    ) {
        throw new TypeError('Invalid notification text.');
    }

    return value.trim();
}

export function normalizeNotificationTargetPath(value = null) {
    if (value === null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        value.length > NOTIFICATION_LIMITS.targetPathLength ||
        !/^\/[A-Za-z0-9/_-]*$/.test(value) ||
        value.startsWith('//') ||
        value.includes('//')
    ) {
        throw new TypeError('Invalid notification target path.');
    }

    return value;
}

export function normalizeNotificationExpiry(value = null) {
    if (value === null) {
        return null;
    }

    if (
        !(value instanceof Date) ||
        !Number.isFinite(value.getTime()) ||
        value.getUTCFullYear() < 1000 ||
        value.getUTCFullYear() > 9999 ||
        value.getTime() <= Date.now()
    ) {
        throw new TypeError('Invalid notification expiration.');
    }

    return value.toISOString().slice(0, 23).replace('T', ' ');
}

export function assertPreferenceEnabled(value) {
    if (typeof value !== 'boolean') {
        throw new TypeError('Invalid notification preference.');
    }

    return value;
}
