import { z } from 'zod';

import {
    OUTBOX_STATUS,
} from '../outbox.constants.js';

const emptyQuery = z.object({}).strict();

const MAXIMUM_CURSOR_LENGTH = 2048;
const MAXIMUM_PAGE_SIZE = 100;

const utcTimestamp = z.string()
    .max(24)
    .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/,
    )
    .transform((value) =>
        value.length === 20
            ? value.replace(/Z$/, '.000Z')
            : value,
    )
    .refine((value) => {
        const date = new Date(value);

        return (
            Number.isFinite(date.getTime()) &&
            date.getUTCFullYear() >= 1000 &&
            date.toISOString() === value
        );
    }, {
        message: 'Invalid UTC timestamp.',
    });

const limit = z.string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(
        z.number()
            .int()
            .min(1)
            .max(MAXIMUM_PAGE_SIZE),
    );

const publicId = z.string()
    .regex(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    )
    .transform((value) => value.toLowerCase())
    .refine(
        (value) =>
            value !== '00000000-0000-0000-0000-000000000000',
        {
            message: 'Invalid public identifier.',
        },
    );

const cursor = z.string()
    .min(1)
    .max(MAXIMUM_CURSOR_LENGTH)
    .regex(
        /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
    );

const listQuery = z.object({
    status: z.enum(
        Object.values(OUTBOX_STATUS),
    ).optional(),

    eventType: z.string()
        .min(1)
        .max(100)
        .regex(
            /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+\.v[1-9][0-9]*$/,
        )
        .optional(),

    aggregateType: z.string()
        .min(1)
        .max(100)
        .regex(/^[a-z][a-z0-9_]*$/)
        .optional(),

    aggregateId: z.string()
        .min(1)
        .max(100)
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/)
        .optional(),

    availableFrom: utcTimestamp.optional(),

    availableUntil: utcTimestamp.optional(),

    limit: limit.optional(),

    cursor: cursor.optional(),
}).strict().superRefine((value, context) => {
    if (
        value.availableFrom !== undefined &&
        value.availableUntil !== undefined &&
        value.availableFrom >= value.availableUntil
    ) {
        context.addIssue({
            code: 'custom',
            path: ['availableUntil'],
            message:
                'The ending timestamp must follow the starting timestamp.',
        });
    }
});

export const outboxListValidation = Object.freeze({
    query: listQuery,
});

export const outboxDetailValidation = Object.freeze({
    params: z.object({
        publicId,
    }).strict(),

    query: emptyQuery,
});

export const outboxEmptyValidation = Object.freeze({
    query: emptyQuery,
});