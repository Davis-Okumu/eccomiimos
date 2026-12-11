import slugify from 'slugify';

export function normalizeText(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Text must be a string.');
    }

    return value
        .normalize('NFC')
        .replace(/\s+/gu, ' ')
        .trim();
}

export function normalizeMultilineText(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Text must be a string.');
    }

    return value
        .normalize('NFC')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .trim();
}

export function nullableText(value) {
    if (value === undefined || value === null) {
        return null;
    }

    return normalizeText(value) || null;
}

export function createSlug(value, maxLength = 120) {
    if (
        !Number.isSafeInteger(maxLength) ||
        maxLength < 1 ||
        maxLength > 255
    ) {
        throw new RangeError('Invalid slug length.');
    }

    return slugify(normalizeText(value), {
        lower: true,
        strict: true,
        trim: true,
        replacement: '-',
    })
        .slice(0, maxLength)
        .replace(/-+$/g, '');
}

export function truncateText(
    value,
    maxLength,
    suffix = '...',
) {
    if (
        !Number.isSafeInteger(maxLength) ||
        maxLength < 0 ||
        typeof suffix !== 'string'
    ) {
        throw new RangeError('Invalid truncation parameters.');
    }

    const characters = Array.from(normalizeText(value));

    if (characters.length <= maxLength) {
        return characters.join('');
    }

    const ending = Array.from(suffix);

    if (ending.length >= maxLength) {
        return ending.slice(0, maxLength).join('');
    }

    return (
        characters
            .slice(0, maxLength - ending.length)
            .join('') +
        suffix
    );
}

export function escapeHtml(value) {
    if (typeof value !== 'string') {
        throw new TypeError('HTML input must be a string.');
    }

    return value.replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    })[character]);
}

export function escapeSqlLike(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Search value must be a string.');
    }

    return value.replace(/[!%_]/g, '!$&');
}
