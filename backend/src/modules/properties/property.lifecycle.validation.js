import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

const publicId = z.string()
    .uuid()
    .transform((value) => value.toLowerCase());

const rowVersion = z.string()
    .regex(/^[1-9][0-9]{0,19}$/)
    .refine((value) =>
        /^[1-9][0-9]{0,19}$/.test(value) &&
        BigInt(value) < 18446744073709551615n
    );

const lifecycleSchema = z.object({
    rowVersion,
    reason: z.string().trim().min(3).max(500),
}).strict();

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validateLifecyclePropertyId(input) {
    return parse(publicId, input);
}

export function validatePropertyLifecycleMutation(input) {
    return parse(lifecycleSchema, input);
}
