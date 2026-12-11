import {
    advancedPropertyFilterShape,
    assertAdvancedPropertyFilters,
} from './property.search.policy.js';

import { z } from 'zod';

import {
    PROPERTY_STATUS,
    PROPERTY_AREA_UNIT,
} from '../../constants/property.constants.js';

import {
    PROPERTY_LISTING_TYPE,
    PROPERTY_POLICY,
} from './property.policy.js';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

const uuid = z.string().uuid();

const slug = z.string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const money = z.string()
    .regex(/^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,4})?$/);

const area = z.string()
    .regex(/^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/);

const nullableText = (maximum) =>
    z.string().trim().max(maximum).nullable().default(null);

const nullableCount = z.number()
    .int()
    .min(0)
    .max(65535)
    .nullable()
    .default(null);

const positiveIntegerString = z.string()
    .regex(/^[1-9][0-9]{0,5}$/)
    .transform(Number);

const pageNumber = z.union([
    z.number().int(),
    positiveIntegerString,
]);

const listingType = z.enum(
    Object.values(PROPERTY_LISTING_TYPE),
);

const currency = z.string().regex(/^[A-Z]{3}$/);

const draftSchema = z.object({
    propertyTypeId: uuid,
    locationId: uuid,
    title: z.string().trim().min(1).max(255),
    slug,
    summary: nullableText(5000),
    description: nullableText(100000),
    listingType,
    currency: currency.default('KES'),
    askingPrice: money.nullable().default(null),
    minimumPrice: money.nullable().default(null),
    priceOnRequest: z.boolean().default(false),
    rentalPeriod: nullableText(30),
    bedrooms: nullableCount,
    bathrooms: nullableCount,
    parkingSpaces: nullableCount,
    landArea: area.nullable().default(null),
    floorArea: area.nullable().default(null),
    areaUnit: z.enum(
        Object.values(PROPERTY_AREA_UNIT),
    ).nullable().default(null),
    yearBuilt: z.number()
        .int()
        .min(1000)
        .max(new Date().getUTCFullYear() + 5)
        .nullable()
        .default(null),
    addressLine: nullableText(500),
    latitude: z.number().min(-90).max(90).nullable().default(null),
    longitude: z.number().min(-180).max(180).nullable().default(null),
    showExactLocation: z.boolean().default(false),
    isFeatured: z.boolean().default(false),
    isNegotiable: z.boolean().default(false),
    seoTitle: nullableText(255),
    seoDescription: nullableText(500),
}).strict().superRefine((value, context) => {
    const issue = (field, message) => context.addIssue({
        code: 'custom',
        path: [field],
        message,
    });

    if ((value.latitude === null) !== (value.longitude === null)) {
        issue('latitude', 'Both coordinates are required.');
    }

    if (
        value.minimumPrice !== null &&
        (
            value.askingPrice === null ||
            decimalUnits(value.minimumPrice) >
                decimalUnits(value.askingPrice)
        )
    ) {
        issue('minimumPrice', 'Invalid minimum price.');
    }

    if (
        (value.landArea !== null || value.floorArea !== null) &&
        value.areaUnit === null
    ) {
        issue('areaUnit', 'An area unit is required.');
    }

    if (
        value.listingType === 'sale' &&
        value.rentalPeriod !== null
    ) {
        issue('rentalPeriod', 'Not applicable to sale listings.');
    }
});

function decimalUnits(value) {
    const [whole, fraction = ''] = value.split('.');

    return BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'));
}

const publicFilterSchema = z.object({
    ...advancedPropertyFilterShape,
    page: pageNumber
        .pipe(z.number().min(1).max(PROPERTY_POLICY.maximumPage))
        .default(1),
    limit: pageNumber
        .pipe(z.number().min(1).max(PROPERTY_POLICY.maximumPageSize))
        .default(20),
    search: z.string().trim().max(150).optional(),
    propertyTypeId: uuid.optional(),
    locationId: uuid.optional(),
    listingType: listingType.optional(),
    currency: currency.optional(),
    minimumPrice: money.optional(),
    maximumPrice: money.optional(),
    sort: z.enum([
        'newest',
        'price_asc',
        'price_desc',
        'title',
    ]).default('newest'),
}).strict();

const adminFilterSchema = publicFilterSchema.omit({
    countyId: true,
    minimumBedrooms: true,
    minimumBathrooms: true,
    minimumParkingSpaces: true,
    minimumLandArea: true,
    maximumLandArea: true,
    minimumFloorArea: true,
    maximumFloorArea: true,
    areaUnit: true,
    amenityIds: true,
    features: true,
    featuredOnly: true,
    availableNow: true,
    hasAvailableUnits: true,
    excludePropertyId: true,
}).extend({
    status: z.enum(Object.values(PROPERTY_STATUS)).optional(),
});

function parse(schema, value) {
    const result = schema.safeParse(value);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

function validateRange(value) {
    if (
        value.minimumPrice !== undefined &&
        value.maximumPrice !== undefined &&
        decimalUnits(value.minimumPrice) >
            decimalUnits(value.maximumPrice)
    ) {
        throw validationErrorFromZod({
            issues: [{
                path: ['maximumPrice'],
                code: 'invalid_range',
            }],
        });
    }

    if (
        (value.minimumPrice !== undefined ||
         value.maximumPrice !== undefined) &&
        !value.currency
    ) {
        throw validationErrorFromZod({
            issues: [{
                path: ['currency'],
                code: 'required',
            }],
        });
    }

    return value;
}

export const validatePropertyDraft = (value) =>
    parse(draftSchema, value);

export const validatePropertyPublicId = (value) =>
    parse(uuid, value);

export const validatePropertySlug = (value) =>
    parse(slug, value);

export const validatePublicPropertyFilters = (value = {}) =>
    assertAdvancedPropertyFilters(
        validateRange(parse(publicFilterSchema, value)),
    );

export const validateAdminPropertyFilters = (value = {}) =>
    validateRange(parse(adminFilterSchema, value));
