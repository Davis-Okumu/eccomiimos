import { z } from 'zod';

import {
    ValidationError,
} from '../../errors/index.js';

const commonFields = {
    firstName: z.string()
        .trim().min(1).max(100).optional(),

    lastName: z.string()
        .trim().min(1).max(100).optional(),

    phone: z.string()
        .trim().min(1).max(32)
        .nullable().optional(),
};

function requireChanges(value) {
    return Object.keys(value).length > 0;
}

const administratorSchema = z.object({
    ...commonFields,

    jobTitle: z.string()
        .trim().min(1).max(150)
        .nullable().optional(),

    department: z.string()
        .trim().min(1).max(100)
        .nullable().optional(),
}).strict().refine(requireChanges);

const clientSchema = z.object({
    ...commonFields,

    companyName: z.string()
        .trim().min(1).max(200)
        .nullable().optional(),
}).strict().refine(requireChanges);

const statusSchema = z.object({
    status: z.enum([
        'active',
        'inactive',
    ]),
}).strict();

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw new ValidationError(
            result.error.issues.map((issue) => ({
                field: issue.path.join('.'),
                code: 'INVALID_VALUE',
            })),
        );
    }

    return result.data;
}

export function validateAdministratorUpdate(input) {
    return parse(administratorSchema, input);
}

export function validateClientUpdate(input) {
    return parse(clientSchema, input);
}

export function validateClientStatus(input) {
    return parse(statusSchema, input);
}