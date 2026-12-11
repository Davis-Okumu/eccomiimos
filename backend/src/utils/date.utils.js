import { DateTime } from 'luxon';

import {
    BUSINESS_DEFAULTS,
} from '../constants/app.constants.js';

export function utcNow() {
    return DateTime.utc().toJSDate();
}

export function utcNowIso() {
    return DateTime.utc().toISO();
}

export function parseDateTime(value, zone = 'UTC') {
    let result;

    if (value instanceof Date) {
        result = DateTime.fromJSDate(value, { zone });
    } else if (typeof value === 'string') {
        result = DateTime.fromISO(value, {
            zone,
            setZone: true,
        });
    } else if (typeof value === 'number') {
        result = DateTime.fromMillis(value, { zone });
    } else {
        throw new TypeError('Unsupported date value.');
    }

    if (!result.isValid) {
        throw new RangeError('Invalid date or timezone.');
    }

    return result;
}

export function toUtcIso(value, sourceZone = 'UTC') {
    return parseDateTime(value, sourceZone)
        .toUTC()
        .toISO();
}

export function toDatabaseDateTime(
    value,
    sourceZone = 'UTC',
) {
    return parseDateTime(value, sourceZone)
        .toUTC()
        .toFormat('yyyy-MM-dd HH:mm:ss.SSS');
}

export function toBusinessDateTime(
    value,
    timezone = BUSINESS_DEFAULTS.TIMEZONE,
) {
    const result = parseDateTime(value)
        .setZone(timezone);

    if (!result.isValid) {
        throw new RangeError('Invalid business timezone.');
    }

    return result.toISO();
}

export function addDateDuration(value, duration) {
    const result = parseDateTime(value).plus(duration);

    if (!result.isValid) {
        throw new RangeError('Invalid date duration.');
    }

    return result.toJSDate();
}

export function getBusinessDayRange(
    value,
    timezone = BUSINESS_DEFAULTS.TIMEZONE,
) {
    const date = parseDateTime(value, timezone)
        .setZone(timezone);

    if (!date.isValid) {
        throw new RangeError('Invalid business timezone.');
    }

    const start = date.startOf('day');
    const end = start.plus({ days: 1 });

    return {
        start: start.toUTC().toJSDate(),
        endExclusive: end.toUTC().toJSDate(),
    };
}

export function formatBusinessDate(
    value,
    format = 'dd LLL yyyy',
    timezone = BUSINESS_DEFAULTS.TIMEZONE,
) {
    const result = parseDateTime(value, timezone)
        .setZone(timezone)
        .setLocale(BUSINESS_DEFAULTS.LOCALE);

    if (!result.isValid) {
        throw new RangeError('Invalid business date.');
    }

    return result.toFormat(format);
}
