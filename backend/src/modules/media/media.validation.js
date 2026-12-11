import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

const uploadSchema = z.object({
    visibility: z.enum([
        'public',
        'private',
    ]).default('private'),

    altText: z.string().trim().max(500)
        .optional(),

    caption: z.string().trim().max(2000)
        .optional(),
}).strict();

const publicIdSchema = z.string().uuid();

const listSchema = z.object({
    page: z.coerce.number().int()
        .min(1).max(100000).default(1),

    limit: z.coerce.number().int()
        .min(1).max(100).default(24),

    visibility: z.enum([
        'public',
        'private',
    ]).optional(),
}).strict();

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validateMediaUpload(input) {
    return parse(uploadSchema, input);
}

export function validateMediaPublicId(input) {
    return parse(publicIdSchema, input);
}

export function validateMediaList(input) {
    return parse(listSchema, input);
}