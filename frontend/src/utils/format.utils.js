import { appConfig } from '../config/app.config.js';

export function formatCurrency(
    value,
    currency = appConfig.currency,
) {
    if (
        value === null ||
        value === undefined ||
        value === ''
    ) {
        return 'Price on request';
    }

    const amount = Number(value);

    if (!Number.isFinite(amount)) {
        return 'Price on request';
    }

    return new Intl.NumberFormat(
        appConfig.locale,
        {
            style: 'currency',
            currency,
            maximumFractionDigits: 0,
        },
    ).format(amount);
}

export function formatDate(value, options = {}) {
    if (!value) {
        return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    return new Intl.DateTimeFormat(
        appConfig.locale,
        {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: appConfig.timezone,
            ...options,
        },
    ).format(date);
}

export function truncateText(value, maximum = 140) {
    const text = String(value ?? '').trim();

    if (text.length <= maximum) {
        return text;
    }

    return `${text.slice(0, maximum).trimEnd()}...`;
}
