import {
    PAGINATION_DEFAULTS,
} from '../constants/pagination.constants.js';

function parsePositiveInteger(value, fallback) {
    if (value === undefined || value === null || value === '') {
        return fallback;
    }

    if (
        typeof value !== 'number' &&
        (
            typeof value !== 'string' ||
            !/^\d+$/.test(value)
        )
    ) {
        throw new TypeError('Invalid pagination value.');
    }

    const parsed = Number(value);

    if (
        !Number.isSafeInteger(parsed) ||
        parsed < 1
    ) {
        throw new RangeError('Pagination value must be positive.');
    }

    return parsed;
}

export function normalizePagination(query = {}) {
    const page = parsePositiveInteger(
        query.page,
        PAGINATION_DEFAULTS.PAGE,
    );

    const requestedLimit = parsePositiveInteger(
        query.limit,
        PAGINATION_DEFAULTS.PAGE_SIZE,
    );

    const limit = Math.min(
        requestedLimit,
        PAGINATION_DEFAULTS.MAX_PAGE_SIZE,
    );

    const offset = (page - 1) * limit;

    if (!Number.isSafeInteger(offset)) {
        throw new RangeError('Pagination offset exceeds safe range.');
    }

    return {
        page,
        limit,
        offset,
    };
}

export function createPaginationMetadata(
    total,
    pagination,
) {
    if (
        !Number.isSafeInteger(total) ||
        total < 0
    ) {
        throw new RangeError('Invalid record count.');
    }

    const { page, limit } = normalizePagination(pagination);

    const totalPages = Math.ceil(total / limit);

    return {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
        nextPage: page < totalPages ? page + 1 : null,
        previousPage:
            page > 1 && totalPages > 0
                ? page - 1
                : null,
    };
}

export function createPaginatedResult(
    items,
    total,
    pagination,
) {
    if (!Array.isArray(items)) {
        throw new TypeError('Paginated items must be an array.');
    }

    return {
        items,
        pagination: createPaginationMetadata(
            total,
            pagination,
        ),
    };
}
