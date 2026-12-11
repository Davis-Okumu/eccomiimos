import { z } from 'zod';

export const TEMPLATE_MUTATION_LIMITS = Object.freeze({
    code: 100,
    channel: 30,
    locale: 20,
    subject: 500,
    body: 100000,
    reason: 500,
});

const codeSchema = z
    .string()
    .min(1)
    .max(TEMPLATE_MUTATION_LIMITS.code)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/);

const channelSchema = z
    .string()
    .min(1)
    .max(TEMPLATE_MUTATION_LIMITS.channel)
    .regex(/^[a-z][a-z0-9_-]*$/);

const localeSchema = z
    .string()
    .min(1)
    .max(TEMPLATE_MUTATION_LIMITS.locale)
    .regex(/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/);

const subjectSchema = z
    .string()
    .max(TEMPLATE_MUTATION_LIMITS.subject)
    .refine(
        (value) => !/[\r\n\u0000]/u.test(value),
        'Invalid subject characters.',
    )
    .nullable();

const bodySchema = z
    .string()
    .min(1)
    .max(TEMPLATE_MUTATION_LIMITS.body)
    .refine(
        (value) => value.trim().length > 0,
        'Template body cannot be blank.',
    )
    .refine(
        (value) => !value.includes('\u0000'),
        'Invalid template body characters.',
    );

const reasonSchema = z
    .string()
    .trim()
    .min(1)
    .max(TEMPLATE_MUTATION_LIMITS.reason)
    .refine(
        (value) => !/[\u0000-\u001f\u007f]/u.test(value),
        'Invalid reason characters.',
    );

export const templateMutationPublicIdSchema = z
    .string()
    .uuid();

export const createTemplateMutationSchema = z
    .object({
        code: codeSchema,
        channel: channelSchema,
        locale: localeSchema,
        subjectTemplate: subjectSchema,
        bodyTemplate: bodySchema,
        reason: reasonSchema,
    })
    .strict();

export const updateTemplateMutationSchema = z
    .object({
        subjectTemplate: subjectSchema.optional(),
        bodyTemplate: bodySchema.optional(),
        reason: reasonSchema,
    })
    .strict()
    .refine(
        (value) =>
            value.subjectTemplate !== undefined ||
            value.bodyTemplate !== undefined,
        'At least one template content field is required.',
    );

export const templateActivationMutationSchema = z
    .object({
        active: z.boolean(),
        reason: reasonSchema,
    })
    .strict();

export function parseTemplateCreation(input) {
    return createTemplateMutationSchema.parse(input);
}

export function parseTemplateUpdate(input) {
    return updateTemplateMutationSchema.parse(input);
}

export function parseTemplateActivation(input) {
    return templateActivationMutationSchema.parse(input);
}

export function parseTemplateMutationPublicId(input) {
    return templateMutationPublicIdSchema.parse(input);
}
