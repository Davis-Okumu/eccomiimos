import { z } from 'zod';

import { config } from '../config/env.js';

export const publicIdSchema = z.uuid();

export const databaseIdSchema = z.string()
    .regex(/^[1-9]\d{0,19}$/)
    .refine(
        (value) => BigInt(value) <= 18446744073709551615n,
        'Invalid identifier.',
    );

export const slugSchema = z.string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const emailSchema = z.email()
    .max(254)
    .transform((value) => value.toLowerCase());

export const phoneSchema = z.string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/);

export const currencySchema = z.string()
    .regex(/^[A-Z]{3}$/);

export const moneySchema = z.string()
    .regex(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,4})?$/);

export const paginationSchema = z.strictObject({
    page: z.string()
        .regex(/^[1-9]\d{0,6}$/)
        .transform(Number)
        .optional()
        .default(1),

    limit: z.string()
        .regex(/^[1-9]\d{0,3}$/)
        .transform(Number)
        .pipe(
            z.number().int()
                .min(1)
                .max(config.business.maxPageSize),
        )
        .optional()
        .default(config.business.defaultPageSize),
});

export const publicIdParamsSchema = z.strictObject({
    id: publicIdSchema,
});

export const searchSchema = z.string()
    .trim()
    .min(1)
    .max(200);

export const sortDirectionSchema = z.enum([
    'asc',
    'desc',
]);
