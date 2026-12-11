import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

import {
    validatePropertyDraft,
} from './property.validation.js';

const publicId = z.string().uuid();

const version = z.string()
    .regex(/^[1-9][0-9]{0,19}$/)
    .refine(
        (value) => BigInt(value) < 18446744073709551615n,
        'Invalid row version.',
    );

const reason = z.string()
    .trim()
    .min(3)
    .max(500);

const updateSchema = z.object({
    rowVersion: version,
    reason,
    property: z.record(z.string(), z.unknown()),
}).strict();

const amenitySchema = z.object({
    amenityId: publicId,
    details: z.string()
        .trim()
        .max(500)
        .nullable()
        .default(null),
}).strict();

const replaceAmenitiesSchema = z.object({
    rowVersion: version,
    amenities: z.array(amenitySchema).max(100),
}).strict().superRefine((value, context) => {
    const seen = new Set();

    for (const item of value.amenities) {
        const id = item.amenityId.toLowerCase();

        if (seen.has(id)) {
            context.addIssue({
                code: 'custom',
                path: ['amenities'],
                message: 'Duplicate amenity.',
            });

            break;
        }

        seen.add(id);
    }
});

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validatePropertyReplacement(input) {
    const value = parse(updateSchema, input);

    return {
        rowVersion: value.rowVersion,
        reason: value.reason,
        property: validatePropertyDraft(value.property),
    };
}

export function validatePropertyAmenityReplacement(input) {
    return parse(replaceAmenitiesSchema, input);
}
