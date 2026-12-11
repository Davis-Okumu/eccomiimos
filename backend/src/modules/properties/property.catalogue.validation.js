import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

export const CATALOGUE_KIND = Object.freeze({
    PROPERTY_TYPE: 'property_type',
    AMENITY_CATEGORY: 'amenity_category',
    AMENITY: 'amenity',
});

const uuid = z.string().uuid();

const name = z.string().trim().min(1).max(150);

const slug = z.string()
    .trim()
    .min(1)
    .max(180)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const description = z.string()
    .trim()
    .max(10000)
    .nullable()
    .default(null);

const icon = z.string()
    .trim()
    .max(100)
    .nullable()
    .default(null);

const sortOrder = z.number()
    .int()
    .min(0)
    .max(1000000)
    .default(0);

const typeMetadata = z.object({
    name,
    slug,
    description,
    icon,
    sortOrder,
}).strict();

const categoryMetadata = z.object({
    name,
    slug,
    sortOrder,
}).strict();

const amenityMetadata = z.object({
    name,
    slug,
    description,
    icon,
}).strict();

const createSchemas = Object.freeze({
    property_type: typeMetadata.extend({
        parentId: uuid.nullable().default(null),
    }),
    amenity_category: categoryMetadata,
    amenity: amenityMetadata.extend({
        categoryId: uuid,
    }),
});

const updateSchemas = Object.freeze({
    property_type: typeMetadata,
    amenity_category: categoryMetadata,
    amenity: amenityMetadata,
});

const listSchema = z.object({
    page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),
    limit: z.coerce.number()
        .int()
        .min(1)
        .max(100)
        .default(20),
    search: z.string()
        .trim()
        .max(150)
        .optional(),
    active: z.enum([
        'all',
        'active',
        'inactive',
    ]).default('all'),
}).strict();

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validateCatalogueKind(value) {
    return parse(
        z.enum(Object.values(CATALOGUE_KIND)),
        value,
    );
}

export function validateCataloguePublicId(value) {
    return parse(uuid, value);
}

export function validateCatalogueCreate(kind, input) {
    return parse(
        createSchemas[validateCatalogueKind(kind)],
        input,
    );
}

export function validateCatalogueUpdate(kind, input) {
    return parse(
        updateSchemas[validateCatalogueKind(kind)],
        input,
    );
}

export function validateCatalogueFilters(input = {}) {
    return parse(listSchema, input);
}
