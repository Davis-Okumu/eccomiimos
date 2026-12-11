import { z } from 'zod';

/**
 * Shared role and access-control request validation.
 *
 * Validation establishes request shape only.
 * Authorization remains the responsibility of the
 * authentication middleware and business services.
 */

export const roleScopeSchema = z.enum([
    'admin',
    'client',
]);

export const rolePublicIdSchema = z.uuid()
    .transform((value) => value.toLowerCase());

export const roleCodeSchema = z.string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-z][a-z0-9_]*$/);

export const roleNameSchema = z.string()
    .trim()
    .min(1)
    .max(150);

export const roleDescriptionSchema = z.string()
    .trim()
    .max(5000)
    .nullable();

export const mutationReasonSchema = z.string()
    .trim()
    .min(1)
    .max(500);

export const roleVersionSchema = z.union([
    z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    z.string()
        .regex(/^[1-9]\d{0,15}$/),
]).transform((value) => Number(value))
    .refine(
        (value) => Number.isSafeInteger(value)
            && value > 0,
        {
            message: 'Invalid role version.',
        },
    );

export const currentPasswordSchema = z.string()
    .min(1)
    .max(128)
    .refine(
        (value) =>
            Buffer.byteLength(value, 'utf8') <= 1024,
        {
            message: 'Invalid password length.',
        },
    );

export const freshMfaCodeSchema = z.string()
    .regex(/^\d{6}$/);

export const mutationCredentialsSchema = z.object({
    reason: mutationReasonSchema,
    currentPassword: currentPasswordSchema,
    code: freshMfaCodeSchema,
}).strict();

export const versionedMutationSchema =
    mutationCredentialsSchema.extend({
        rowVersion: roleVersionSchema,
    }).strict();

export const queryBooleanSchema = z.enum([
    'true',
    'false',
]).transform((value) => value === 'true');

const positiveIntegerQuerySchema = z.string()
    .regex(/^[1-9]\d{0,8}$/)
    .transform(Number);

export const rbacPaginationSchema = z.object({
    page: positiveIntegerQuerySchema
        .optional()
        .transform((value) => value ?? 1),

    limit: positiveIntegerQuerySchema
        .optional()
        .transform((value) => value ?? 25)
        .refine(
            (value) => value <= 100,
            {
                message: 'Maximum page size is 100.',
            },
        ),
}).strict();

export const roleScopeParamsSchema = z.object({
    scope: roleScopeSchema,
}).strict();

export const roleParamsSchema = z.object({
    scope: roleScopeSchema,
    rolePublicId: rolePublicIdSchema,
}).strict();

export const listRolesQuerySchema =
    rbacPaginationSchema.extend({
        includeArchived: queryBooleanSchema
            .optional()
            .transform((value) => value ?? false),
    }).strict();

export const createRoleBodySchema =
    mutationCredentialsSchema.extend({
        code: roleCodeSchema,
        name: roleNameSchema,
        description: roleDescriptionSchema.optional(),
    }).strict();

export const updateRoleBodySchema =
    versionedMutationSchema.extend({
        name: roleNameSchema,
        description: roleDescriptionSchema.optional(),
    }).strict();

export const archiveRoleBodySchema =
    versionedMutationSchema;

export const restoreRoleBodySchema =
    versionedMutationSchema;

export const setRoleStatusBodySchema =
    versionedMutationSchema.extend({
        active: z.boolean(),
    }).strict();

export const roleAssignedAccountsQuerySchema =
    rbacPaginationSchema;

export const roleAssignmentHistoryQuerySchema =
    rbacPaginationSchema;