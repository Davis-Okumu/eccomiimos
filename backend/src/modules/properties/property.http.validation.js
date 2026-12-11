import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    validatePublicPropertyFilters,
    validateAdminPropertyFilters,
} from './property.validation.js';

const MAXIMUM_QUERY_FIELDS = 40;
const MAXIMUM_QUERY_VALUE_LENGTH = 16384;

const forbiddenKeys = new Set([
    '__proto__',
    'constructor',
    'prototype',
]);

function invalidQuery() {
    return new BadRequestError(
        'Invalid property query parameters.',
    );
}

function normalizeScalar(value) {
    if (
        typeof value !== 'string' ||
        value.length > MAXIMUM_QUERY_VALUE_LENGTH
    ) {
        throw invalidQuery();
    }

    return value;
}

export function normalizePropertyQuery(query = {}) {
    if (
        !query ||
        typeof query !== 'object' ||
        Array.isArray(query)
    ) {
        throw invalidQuery();
    }

    const entries = Object.entries(query);

    if (entries.length > MAXIMUM_QUERY_FIELDS) {
        throw invalidQuery();
    }

    const result = Object.create(null);

    for (const [key, value] of entries) {
        if (
            forbiddenKeys.has(key) ||
            key.length > 80 ||
            !/^[a-zA-Z][a-zA-Z0-9]*$/.test(key)
        ) {
            throw invalidQuery();
        }

        if (key === 'amenityIds') {
            const values = Array.isArray(value)
                ? value
                : [value];

            if (values.length > 20) {
                throw invalidQuery();
            }

            result[key] = values.flatMap(
                (item) => normalizeScalar(item).split(','),
            ).map((item) => item.trim());

            if (
                result[key].length > 20 ||
                result[key].some((item) => !item)
            ) {
                throw invalidQuery();
            }

            continue;
        }

        if (key === 'features') {
            const raw = normalizeScalar(value);

            try {
                const parsed = JSON.parse(raw);

                if (
                    !Array.isArray(parsed) ||
                    parsed.length > 20
                ) {
                    throw invalidQuery();
                }

                result[key] = parsed;
            } catch {
                throw invalidQuery();
            }

            continue;
        }

        result[key] = normalizeScalar(value);

        if (
            [
                'minimumBedrooms',
                'minimumBathrooms',
                'minimumParkingSpaces',
            ].includes(key) &&
            !/^[0-9]{1,5}$/.test(result[key])
        ) {
            throw invalidQuery();
        }
    }

    return result;
}

export function normalizePublicPropertyQuery(query) {
    return validatePublicPropertyFilters(
        normalizePropertyQuery(query),
    );
}

export function normalizeAdminPropertyQuery(query) {
    return validateAdminPropertyFilters(
        normalizePropertyQuery(query),
    );
}

export function normalizePropertyPaginationQuery(query) {
    const result = normalizePropertyQuery(query);

    for (const key of Object.keys(result)) {
        if (!['page', 'limit'].includes(key)) {
            throw invalidQuery();
        }
    }

    return result;
}

export function normalizeDiscoveryQuery(query) {
    const result = normalizePropertyQuery(query);

    for (const key of Object.keys(result)) {
        if (key !== 'limit') {
            throw invalidQuery();
        }
    }

    return result;
}
