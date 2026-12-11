import { z } from 'zod';

import {
    roleScopeSchema,
    rolePublicIdSchema,
    queryBooleanSchema,
    rbacPaginationSchema,
    versionedMutationSchema,
} from '../roles/roles.validation.js';

/**
 * Permission catalogue and role-permission mutations.
 *
 * Permission delegation and scope compatibility are
 * independently enforced by the permission service.
 */

export const permissionPublicIdSchema = z.uuid()
    .transform((value) => value.toLowerCase());

export const permissionFilterSchema = z.string()
    .regex(/^[a-z][a-z0-9-]{0,99}$/);

export const permissionAccessScopeSchema = z.enum([
    'own',
    'assigned',
    'all',
]);

export const permissionScopeParamsSchema = z.object({
    scope: roleScopeSchema,
}).strict();

export const permissionParamsSchema = z.object({
    scope: roleScopeSchema,
    permissionPublicId: permissionPublicIdSchema,
}).strict();

export const rolePermissionsParamsSchema = z.object({
    scope: roleScopeSchema,
    rolePublicId: rolePublicIdSchema,
}).strict();

export const rolePermissionParamsSchema = z.object({
    scope: roleScopeSchema,
    rolePublicId: rolePublicIdSchema,
    permissionPublicId: permissionPublicIdSchema,
}).strict();

export const listPermissionsQuerySchema =
    rbacPaginationSchema.extend({
        resource: permissionFilterSchema.optional(),

        action: permissionFilterSchema.optional(),

        accessScope: permissionAccessScopeSchema.optional(),

        includeInactive: queryBooleanSchema
            .optional()
            .transform((value) => value ?? false),
    }).strict();

export const grantRolePermissionBodySchema =
    versionedMutationSchema;

export const revokeRolePermissionBodySchema =
    versionedMutationSchema;

export const rolePermissionHistoryQuerySchema =
    rbacPaginationSchema;