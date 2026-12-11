import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

const version = z.string()
    .regex(/^[1-9][0-9]{0,19}$/)
    .refine((value) =>
        BigInt(value) < 18446744073709551615n
    );

const money = z.string()
    .regex(/^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,4})?$/)
    .nullable()
    .default(null);

const area = z.string()
    .regex(/^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/)
    .nullable()
    .default(null);

const reason = z.string().trim().min(3).max(500);

const unitSchema = z.object({
    unitNumber: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(150)
        .nullable().default(null),
    floorNumber: z.number().int().min(-32768).max(32767)
        .nullable().default(null),
    bedrooms: z.number().int().min(0).max(65535)
        .nullable().default(null),
    bathrooms: z.number().int().min(0).max(65535)
        .nullable().default(null),
    floorArea: area,
    price: money,
    currency: z.string().regex(/^[A-Z]{3}$/).default('KES'),
}).strict();

const createSchema = z.object({
    propertyRowVersion: version,
    unit: unitSchema,
    reason,
}).strict();

const updateSchema = z.object({
    propertyRowVersion: version,
    unitRowVersion: version,
    unit: unitSchema,
    reason,
}).strict();

const listSchema = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validateUnitPublicId(value) {
    return parse(z.string().uuid(), value);
}

export function validateUnitCreation(input) {
    return parse(createSchema, input);
}

export function validateUnitReplacement(input) {
    return parse(updateSchema, input);
}

export function validateUnitList(input = {}) {
    return parse(listSchema, input);
}
