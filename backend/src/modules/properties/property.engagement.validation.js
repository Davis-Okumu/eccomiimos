import { z } from 'zod';

import {
    BadRequestError,
    validationErrorFromZod,
} from '../../errors/validation.error.js';

import {
    validatePublicPropertyFilters,
} from './property.validation.js';

export const PROPERTY_ENGAGEMENT_LIMITS = Object.freeze({
    maximumFavourites: 1000,
    maximumSavedSearches: 50,
    maximumFilterBytes: 16384,
    maximumPage: 1000,
    maximumPageSize: 100,
});

const publicIdSchema = z.string()
    .uuid()
    .transform((value) => value.toLowerCase());

const paginationSchema = z.object({
    page: z.coerce.number()
        .int()
        .min(1)
        .max(PROPERTY_ENGAGEMENT_LIMITS.maximumPage)
        .default(1),

    limit: z.coerce.number()
        .int()
        .min(1)
        .max(PROPERTY_ENGAGEMENT_LIMITS.maximumPageSize)
        .default(20),
}).strict();

const savedSearchSchema = z.object({
    name: z.string().trim().min(1).max(150),

    filters: z.record(
        z.string(),
        z.unknown(),
    ),

    notificationsEnabled: z.boolean().default(false),
}).strict();

const preferenceSchema = z.object({
    notificationsEnabled: z.boolean(),
}).strict();

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validateEngagementPublicId(input) {
    return parse(publicIdSchema, input);
}

export function validateEngagementPagination(input = {}) {
    return parse(paginationSchema, input);
}

export function normalizeSavedSearchFilters(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new BadRequestError(
            'Saved search filters must be an object.',
        );
    }

    const raw = JSON.stringify(input);

    if (
        Buffer.byteLength(raw, 'utf8') >
        PROPERTY_ENGAGEMENT_LIMITS.maximumFilterBytes
    ) {
        throw new BadRequestError(
            'Saved search filters exceed the allowed size.',
        );
    }

    const validated = validatePublicPropertyFilters(input);

    // Pagination belongs to the execution request,
    // not the persistent search definition.
    const {
        page: ignoredPage,
        limit: ignoredLimit,
        ...filters
    } = validated;

    const normalized = JSON.parse(
        JSON.stringify(filters),
    );

    const encoded = JSON.stringify(normalized);

    if (
        Buffer.byteLength(encoded, 'utf8') >
        PROPERTY_ENGAGEMENT_LIMITS.maximumFilterBytes
    ) {
        throw new BadRequestError(
            'Normalized search filters exceed the allowed size.',
        );
    }

    return normalized;
}

export function validateSavedPropertySearch(input) {
    const value = parse(savedSearchSchema, input);

    return {
        name: value.name,
        filters: normalizeSavedSearchFilters(value.filters),
        notificationsEnabled: value.notificationsEnabled,
    };
}

export function validateSavedSearchPreferences(input) {
    return parse(preferenceSchema, input);
}

export function decodeSavedSearchFilters(value) {
    const decoded = typeof value === 'string'
        ? JSON.parse(value)
        : value;

    return normalizeSavedSearchFilters(decoded);
}
