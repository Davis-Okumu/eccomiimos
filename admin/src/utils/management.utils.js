export function createPreviewId(prefix = 'preview') {
    return `${prefix}-${crypto.randomUUID()}`;
}

export function slugify(value) {
    return String(value || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function formatMoney(value, currency = 'KES') {
    if (
        value === null ||
        value === undefined ||
        value === '' ||
        !Number.isFinite(Number(value))
    ) {
        return 'Price on request';
    }

    return new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency,
        maximumFractionDigits: 0,
    }).format(Number(value));
}

export function formatFileSize(bytes) {
    if (!Number.isFinite(bytes)) return 'External image';

    if (bytes < 1024) return `${bytes} B`;

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function matchesSearch(query, values) {
    const needle = String(query || '').trim().toLowerCase();

    return !needle || values.some(value =>
        String(value ?? '').toLowerCase().includes(needle),
    );
}

export function optionalNumber(value) {
    return value === '' || value === null
        ? null
        : Number(value);
}
