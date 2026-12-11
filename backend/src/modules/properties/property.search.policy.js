import { z } from 'zod';

import {
    BadRequestError,
    validationErrorFromZod,
} from '../../errors/validation.error.js';

export const PROPERTY_SEARCH_LIMITS = Object.freeze({
    maximumAmenities: 20,
    maximumFeatures: 20,
    maximumDiscoveryResults: 24,
    maximumFeatureTextLength: 500,
    maximumSelectionLength: 150,
});

const uuid = z.string()
    .uuid()
    .transform((value) => value.toLowerCase());

const nonNegativeInteger = z.coerce.number()
    .int()
    .min(0)
    .max(65535);

const areaValue = z.string()
    .regex(/^[0-9]{1,12}(?:\.[0-9]{1,4})?$/);

const featureNumber = z.string()
    .regex(/^-?[0-9]{1,13}(?:\.[0-9]{1,6})?$/);

const booleanFilter = z.union([
    z.boolean(),
    z.enum(['true', 'false']),
]).transform((value) =>
    value === true || value === 'true'
);

const featureFilter = z.discriminatedUnion('operator', [
    z.object({
        featureId: uuid,
        operator: z.literal('text_equals'),
        value: z.string().trim().min(1).max(500),
    }).strict(),

    z.object({
        featureId: uuid,
        operator: z.literal('number_equals'),
        value: featureNumber,
    }).strict(),

    z.object({
        featureId: uuid,
        operator: z.literal('number_minimum'),
        value: featureNumber,
    }).strict(),

    z.object({
        featureId: uuid,
        operator: z.literal('number_maximum'),
        value: featureNumber,
    }).strict(),

    z.object({
        featureId: uuid,
        operator: z.literal('boolean_equals'),
        value: z.boolean(),
    }).strict(),

    z.object({
        featureId: uuid,
        operator: z.literal('select_equals'),
        value: z.string().trim().min(1).max(150),
    }).strict(),

    z.object({
        featureId: uuid,
        operator: z.literal('multi_select_contains'),
        value: z.string().trim().min(1).max(150),
    }).strict(),
]);

export const advancedPropertyFilterShape = {
    countyId: uuid.optional(),

    minimumBedrooms: nonNegativeInteger.optional(),
    minimumBathrooms: nonNegativeInteger.optional(),
    minimumParkingSpaces: nonNegativeInteger.optional(),

    minimumLandArea: areaValue.optional(),
    maximumLandArea: areaValue.optional(),

    minimumFloorArea: areaValue.optional(),
    maximumFloorArea: areaValue.optional(),

    areaUnit: z.string()
        .trim()
        .min(1)
        .max(30)
        .optional(),

    amenityIds: z.array(uuid)
        .max(PROPERTY_SEARCH_LIMITS.maximumAmenities)
        .optional(),

    features: z.array(featureFilter)
        .max(PROPERTY_SEARCH_LIMITS.maximumFeatures)
        .optional(),

    featuredOnly: booleanFilter.optional(),
    availableNow: booleanFilter.optional(),
    hasAvailableUnits: booleanFilter.optional(),

    excludePropertyId: uuid.optional(),
};

function decimalUnits(value, scale = 4) {
    const [whole, fraction = ''] = value.split('.');

    return BigInt(whole) * (10n ** BigInt(scale)) +
        BigInt(fraction.padEnd(scale, '0'));
}

export function assertAdvancedPropertyFilters(filters) {
    const areaFields = [
        'minimumLandArea',
        'maximumLandArea',
        'minimumFloorArea',
        'maximumFloorArea',
    ];

    if (
        areaFields.some(
            (field) => filters[field] !== undefined,
        ) &&
        !filters.areaUnit
    ) {
        throw new BadRequestError(
            'Area filtering requires an explicit area unit.',
        );
    }

    for (const [minimum, maximum] of [
        ['minimumLandArea', 'maximumLandArea'],
        ['minimumFloorArea', 'maximumFloorArea'],
    ]) {
        if (
            filters[minimum] !== undefined &&
            filters[maximum] !== undefined &&
            decimalUnits(filters[minimum]) >
                decimalUnits(filters[maximum])
        ) {
            throw new BadRequestError(
                'Invalid property area range.',
            );
        }
    }

    if (
        filters.amenityIds &&
        new Set(filters.amenityIds).size !==
            filters.amenityIds.length
    ) {
        throw new BadRequestError(
            'Duplicate amenity filters are not permitted.',
        );
    }

    const featureKeys = new Set();

    for (const feature of filters.features ?? []) {
        const key = JSON.stringify([
            feature.featureId,
            feature.operator,
            feature.value,
        ]);

        if (featureKeys.has(key)) {
            throw new BadRequestError(
                'Duplicate property feature filter.',
            );
        }

        featureKeys.add(key);
    }

    if (
        ['price_asc', 'price_desc'].includes(filters.sort) &&
        !filters.currency
    ) {
        throw new BadRequestError(
            'Price sorting requires an explicit currency.',
        );
    }

    return filters;
}

const discoveryLimitSchema = z.coerce.number()
    .int()
    .min(1)
    .max(PROPERTY_SEARCH_LIMITS.maximumDiscoveryResults)
    .default(8);

export function validateDiscoveryLimit(value) {
    const result = discoveryLimitSchema.safeParse(value);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

/*
 * Only fixed, server-defined SQL expressions are used.
 * Every customer-provided value is parameterized.
 */
export function appendAdvancedPublicConditions(
    filters,
    clauses,
    parameters,
) {
    function add(sql, ...values) {
        clauses.push(sql);
        parameters.push(...values);
    }

    const comparisons = [
        ['countyId', 'c.public_id = ?'],
        ['minimumBedrooms', 'p.bedrooms >= ?'],
        ['minimumBathrooms', 'p.bathrooms >= ?'],
        ['minimumParkingSpaces', 'p.parking_spaces >= ?'],
        ['minimumLandArea', 'p.land_area >= ?'],
        ['maximumLandArea', 'p.land_area <= ?'],
        ['minimumFloorArea', 'p.floor_area >= ?'],
        ['maximumFloorArea', 'p.floor_area <= ?'],
        ['areaUnit', 'p.area_unit = ?'],
        ['excludePropertyId', 'p.public_id <> ?'],
    ];

    for (const [field, expression] of comparisons) {
        if (filters[field] !== undefined) {
            add(expression, filters[field]);
        }
    }

    if (filters.featuredOnly === true) {
        clauses.push('p.is_featured = 1');
    }

    if (filters.availableNow === true) {
        clauses.push(
            `(p.available_from IS NULL
              OR p.available_from <= UTC_DATE())`,
        );
    }

    if (
        ['price_asc', 'price_desc'].includes(filters.sort)
    ) {
        clauses.push('p.asking_price IS NOT NULL');
    }

    for (const amenityId of filters.amenityIds ?? []) {
        add(
            `EXISTS (
                SELECT 1
                FROM property_amenities pa
                JOIN amenities a
                    ON a.id = pa.amenity_id
                JOIN amenity_categories ac
                    ON ac.id = a.category_id
                WHERE pa.property_id = p.id
                  AND a.public_id = ?
                  AND a.is_active = 1
                  AND ac.is_active = 1
            )`,
            amenityId,
        );
    }

    const featureExpressions = Object.freeze({
        text_equals: {
            type: 'text',
            sql: 'v.value_text = ?',
        },
        number_equals: {
            type: 'number',
            sql: 'v.value_number = ?',
        },
        number_minimum: {
            type: 'number',
            sql: 'v.value_number >= ?',
        },
        number_maximum: {
            type: 'number',
            sql: 'v.value_number <= ?',
        },
        boolean_equals: {
            type: 'boolean',
            sql: 'v.value_boolean = ?',
        },
        select_equals: {
            type: 'select',
            sql: 'v.value_text = ?',
        },
        multi_select_contains: {
            type: 'multi_select',
            sql: 'JSON_CONTAINS(v.value_json, JSON_QUOTE(?)) = 1',
        },
    });

    for (const feature of filters.features ?? []) {
        if (!Object.hasOwn(
            featureExpressions,
            feature.operator,
        )) {
            throw new BadRequestError(
                'Unsupported property feature operator.',
            );
        }

        const expression =
            featureExpressions[feature.operator];

        add(
            `EXISTS (
                SELECT 1
                FROM property_feature_values v
                JOIN property_features f
                    ON f.id = v.feature_id
                WHERE v.property_id = p.id
                  AND f.public_id = ?
                  AND f.value_type = ?
                  AND f.is_active = 1
                  AND f.is_filterable = 1
                  AND (
                      f.property_type_id IS NULL
                      OR f.property_type_id = p.property_type_id
                  )
                  AND ${expression.sql}
            )`,
            feature.featureId,
            expression.type,
            typeof feature.value === 'boolean'
                ? Number(feature.value)
                : feature.value,
        );
    }

    if (filters.hasAvailableUnits === true) {
        clauses.push(
            `EXISTS (
                SELECT 1
                FROM property_units u
                WHERE u.property_id = p.id
                  AND u.status = 'active'
                  AND (
                      u.available_from IS NULL
                      OR u.available_from <= UTC_DATE()
                  )
            )`,
        );
    }
}
