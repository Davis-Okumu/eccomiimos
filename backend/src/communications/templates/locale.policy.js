import {
    COMMUNICATION_DEFAULTS,
    COMMUNICATION_LIMITS,
} from '../communications.constants.js';

export function normalizeCommunicationLocale(value) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > COMMUNICATION_LIMITS.localeLength ||
        !/^[A-Za-z0-9-]+$/.test(value)
    ) {
        throw new TypeError('Invalid communication locale.');
    }

    let locale;

    try {
        [locale] = Intl.getCanonicalLocales(value);
    } catch {
        throw new TypeError('Invalid communication locale.');
    }

    if (
        !locale ||
        locale.length > COMMUNICATION_LIMITS.localeLength ||
        new Intl.Locale(locale).baseName !== locale
    ) {
        throw new TypeError('Unsupported communication locale.');
    }

    return locale;
}

export function getCommunicationLocaleCandidates(
    requestedLocale,
    fallbackLocale = COMMUNICATION_DEFAULTS.fallbackLocale,
) {
    const requested = normalizeCommunicationLocale(requestedLocale);
    const fallback = normalizeCommunicationLocale(fallbackLocale);

    return Object.freeze([
        ...new Set([
            requested,
            new Intl.Locale(requested).language,
            fallback,
            new Intl.Locale(fallback).language,
        ]),
    ]);
}

export function selectCommunicationLocale({
    requestedLocale,
    availableLocales,
    fallbackLocale = COMMUNICATION_DEFAULTS.fallbackLocale,
}) {
    if (!Array.isArray(availableLocales)) {
        throw new TypeError('Available locales must be an array.');
    }

    const available = new Set(
        availableLocales.map(normalizeCommunicationLocale),
    );

    const candidates = getCommunicationLocaleCandidates(
        requestedLocale,
        fallbackLocale,
    );

    return candidates.find((locale) => available.has(locale)) ?? null;
}
