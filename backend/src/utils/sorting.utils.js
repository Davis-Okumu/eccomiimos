import {
    SORT_DIRECTION,
} from '../constants/app.constants.js';

export function normalizeSorting({
    sortBy,
    sortDirection,
    allowedFields,
    defaultField = 'created_at',
    defaultDirection = SORT_DIRECTION.DESC,
}) {
    if (
        !Array.isArray(allowedFields) ||
        allowedFields.length === 0
    ) {
        throw new TypeError('Allowed sorting fields are required.');
    }

    const field = sortBy ?? defaultField;

    if (
        typeof field !== 'string' ||
        !allowedFields.includes(field)
    ) {
        throw new RangeError('Unsupported sorting field.');
    }

    const rawDirection = sortDirection ?? defaultDirection;

    if (typeof rawDirection !== 'string') {
        throw new TypeError('Invalid sorting direction.');
    }

    const direction = rawDirection.toLowerCase();

    if (
        direction !== SORT_DIRECTION.ASC &&
        direction !== SORT_DIRECTION.DESC
    ) {
        throw new RangeError('Unsupported sorting direction.');
    }

    return {
        field,
        direction,
    };
}

export function buildOrderBy(
    sorting,
    columnMap,
) {
    if (
        !columnMap ||
        !Object.hasOwn(columnMap, sorting.field)
    ) {
        throw new RangeError('Sorting column is not allowlisted.');
    }

    const column = columnMap[sorting.field];

    if (
        typeof column !== 'string' ||
        !/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?$/.test(column)
    ) {
        throw new TypeError('Invalid SQL column mapping.');
    }

    if (
        sorting.direction !== 'asc' &&
        sorting.direction !== 'desc'
    ) {
        throw new RangeError('Invalid SQL sorting direction.');
    }

    const identifier = column
        .split('.')
        .map((part) => `\`${part}\``)
        .join('.');

    return `${identifier} ${sorting.direction.toUpperCase()}`;
}
