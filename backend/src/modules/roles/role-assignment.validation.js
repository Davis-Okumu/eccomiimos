import { z } from 'zod';

import {
    roleScopeSchema,
    rolePublicIdSchema,
    mutationCredentialsSchema,
    rbacPaginationSchema,
} from './roles.validation.js';

/**
 * Shared administrator and customer account
 * role assignment request validation.
 */

export const accountPublicIdSchema = z.uuid()
    .transform((value) => value.toLowerCase());

/**
 * Only explicit UTC timestamps are accepted.
 *
 * Null represents a permanent assignment.
 * The service validates expiry limits and
 * protected-role restrictions.
 */

export const assignmentExpirySchema = z.string()
    .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/,
    )
    .refine((value) => {
        const timestamp = new Date(value);

        if (!Number.isFinite(timestamp.getTime())) {
            return false;
        }

        const normalized = value.replace(
            /(?:\.(\d{1,3}))?Z$/,
            (_, fraction) =>
                `.${(fraction ?? '').padEnd(3, '0')}Z`,
        );

        return timestamp.toISOString() === normalized;
    }, {
        message: 'Invalid UTC expiry timestamp.',
    })
    .nullable();

export const accountRolesParamsSchema = z.object({
    scope: roleScopeSchema,
    accountPublicId: accountPublicIdSchema,
}).strict();

export const accountRoleParamsSchema = z.object({
    scope: roleScopeSchema,
    accountPublicId: accountPublicIdSchema,
    rolePublicId: rolePublicIdSchema,
}).strict();

export const assignAccountRoleBodySchema =
    mutationCredentialsSchema.extend({
        rolePublicId: rolePublicIdSchema,
        expiresAt: assignmentExpirySchema.optional(),
    }).strict();

export const revokeAccountRoleBodySchema =
    mutationCredentialsSchema;

export const updateAccountRoleExpiryBodySchema =
    mutationCredentialsSchema.extend({
        expiresAt: assignmentExpirySchema,
    }).strict();

export const accountRoleHistoryQuerySchema =
    rbacPaginationSchema;