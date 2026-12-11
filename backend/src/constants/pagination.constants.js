export const PAGINATION_DEFAULTS = Object.freeze({
    PAGE: 1,
    PAGE_SIZE: 20,
    MAX_PAGE_SIZE: 100,
    MIN_PAGE_SIZE: 1,
});

export const PAGINATION_QUERY_FIELDS = Object.freeze({
    PAGE: 'page',
    LIMIT: 'limit',
    SEARCH: 'search',
    SORT_BY: 'sortBy',
    SORT_DIRECTION: 'sortDirection',
});

export const PAGINATION_MODE = Object.freeze({
    OFFSET: 'offset',
    CURSOR: 'cursor',
});
