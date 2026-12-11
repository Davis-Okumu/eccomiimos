import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

import {
    PROPERTY_FEATURE_VALUE_TYPE,
    PROPERTY_FEATURE_LIMITS,
} from './property.feature.policy.js';

const uuid = z.string().uuid();

const rowVersion = z.string()
    .regex(/^[1-9][0-9]{0,19}$/)
    .refine((value) =>
        BigInt(value) < 18446744073709551615n
    );

const options = z.array(
    z.string().trim().min(1).max(150),
).max(100);

const definitionSchema = z.object({
    propertyTypeId: uuid.nullable().default(null),
    code: z.string()
        .min(1)
        .max(100)
        .regex(/^[a-z][a-z0-9_]*$/),
    name: z.string().trim().min(1).max(150),
    valueType: z.enum(
        Object.values(PROPERTY_FEATURE_VALUE_TYPE),
    ),
    unit: z.string().trim().min(1).max(50)
        .nullable().default(null),
    options: options.default([]),
    isFilterable: z.boolean().default(false),
    isRequired: z.boolean().default(false),
}).strict().superRefine((value, context) => {
    const selection =
        value.valueType === 'select' ||
        value.valueType === 'multi_select';

    if (
        (selection && value.options.length === 0) ||
        (!selection && value.options.length > 0) ||
        new Set(value.options).size !== value.options.length
    ) {
        context.addIssue({
            code: 'custom',
            path: ['options'],
            message: 'Invalid feature options.',
        });
    }

    if (
        value.unit !== null &&
        value.valueType !== 'number'
    ) {
        context.addIssue({
            code: 'custom',
            path: ['unit'],
            message: 'Units require numeric features.',
        });
    }
});

const featureValue = z.union([
    z.string().max(5000),
    z.boolean(),
    z.array(z.string().max(150)).max(100),
]);

const assignmentSchema = z.object({
    rowVersion,
    features: z.array(
        z.object({
            featureId: uuid,
            value: featureValue,
        }).strict(),
    ).max(PROPERTY_FEATURE_LIMITS.maximumAssignments),
}).strict().superRefine((value, context) => {
    const ids = value.features.map(
        (item) => item.featureId.toLowerCase(),
    );

    if (new Set(ids).size !== ids.length) {
        context.addIssue({
            code: 'custom',
            path: ['features'],
            message: 'Duplicate property feature.',
        });
    }
});

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validateFeatureDefinition(input) {
    return parse(definitionSchema, input);
}

export function validateFeatureReplacement(input) {
    return parse(assignmentSchema, input);
}
