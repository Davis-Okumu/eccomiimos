import { ApplicationApiError } from './api.errors.js';

export function normalizeEntity(
    payload,
    select = value => value,
) {
    const entity = select(payload);

    if (
        !entity ||
        typeof entity !== 'object' ||
        Array.isArray(entity)
    ) {
        throw new ApplicationApiError(
            'The service returned an unexpected response.',
            { code: 'INVALID_ENTITY_RESPONSE' },
        );
    }

    return entity;
}

export function normalizeCollection(
    payload,
    select = value => value,
) {
    const collection = select(payload);

    if (!Array.isArray(collection)) {
        throw new ApplicationApiError(
            'The service returned an unexpected collection.',
            { code: 'INVALID_COLLECTION_RESPONSE' },
        );
    }

    return collection;
}

export function normalizePagination({
    items,
    page,
    pageSize,
    total,
}) {
    if (
        !Array.isArray(items) ||
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        !Number.isInteger(total) ||
        total < 0 ||
        items.length > pageSize ||
        items.length > total
    ) {
        throw new ApplicationApiError(
            'The service returned invalid pagination information.',
            { code: 'INVALID_PAGINATION_RESPONSE' },
        );
    }

    return {
        items,
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
    };
}
