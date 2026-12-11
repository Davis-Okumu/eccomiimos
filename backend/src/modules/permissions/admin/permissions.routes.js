import { Router } from 'express';

import {
    asyncHandler,
} from '../../../middleware/async-handler.js';

import {
    requireAdministrator,
} from '../../../middleware/authentication.middleware.js';

import {
    requireFullyAuthenticated,
} from '../../auth/session.service.js';

import {
    requirePermission,
} from '../../../middleware/authorization.middleware.js';

import {
    requireCsrf,
} from '../../../middleware/csrf.middleware.js';

import {
    requireJson,
} from '../../../middleware/content-type.middleware.js';

import {
    sensitiveOperationRateLimiter,
} from '../../../middleware/rate-limit.middleware.js';

import {
    validateRequest,
} from '../../../middleware/validate-request.middleware.js';

import {
    permissionScopeParamsSchema,
    permissionParamsSchema,
    rolePermissionsParamsSchema,
    rolePermissionParamsSchema,
    listPermissionsQuerySchema,
    grantRolePermissionBodySchema,
    revokeRolePermissionBodySchema,
    rolePermissionHistoryQuerySchema,
} from './permissions.validation.js';

import {
    listPermissionsController,
    getPermissionController,
    getRolePermissionsController,
    grantRolePermissionController,
    revokeRolePermissionController,
    getRolePermissionHistoryController,
} from './permissions.controller.js';

/**
 * Mounted exclusively under the authenticated
 * administrator interface at /admin/permissions.
 */

export function createAdminPermissionsRouter() {
    const router = Router();

    router.use(requireAdministrator);
    router.use(requireFullyAuthenticated);
    router.use(requireCsrf);

    const readPermissions = requirePermission(
        'permissions',
        'read',
        'all',
    );

    const managePermissions = requirePermission(
        'permissions',
        'manage',
        'all',
    );

    const readRoles = requirePermission(
        'roles',
        'read',
        'all',
    );

    const manageRoles = requirePermission(
        'roles',
        'manage',
        'all',
    );

    const mutationMiddleware = [
        sensitiveOperationRateLimiter,
        requireJson,
        managePermissions,
        manageRoles,
    ];

    router.get(
        '/:scope',
        readPermissions,
        validateRequest({
            params: permissionScopeParamsSchema,
            query: listPermissionsQuerySchema,
        }),
        asyncHandler(listPermissionsController),
    );

    router.get(
        '/:scope/roles/:rolePublicId',
        readPermissions,
        readRoles,
        validateRequest({
            params: rolePermissionsParamsSchema,
        }),
        asyncHandler(getRolePermissionsController),
    );

    router.get(
        '/:scope/roles/:rolePublicId/history',
        readPermissions,
        readRoles,
        validateRequest({
            params: rolePermissionsParamsSchema,
            query: rolePermissionHistoryQuerySchema,
        }),
        asyncHandler(getRolePermissionHistoryController),
    );

    router.post(
        '/:scope/roles/:rolePublicId/:permissionPublicId/grant',
        ...mutationMiddleware,
        validateRequest({
            params: rolePermissionParamsSchema,
            body: grantRolePermissionBodySchema,
        }),
        asyncHandler(grantRolePermissionController),
    );

    router.post(
        '/:scope/roles/:rolePublicId/:permissionPublicId/revoke',
        ...mutationMiddleware,
        validateRequest({
            params: rolePermissionParamsSchema,
            body: revokeRolePermissionBodySchema,
        }),
        asyncHandler(revokeRolePermissionController),
    );

    router.get(
        '/:scope/:permissionPublicId',
        readPermissions,
        validateRequest({
            params: permissionParamsSchema,
        }),
        asyncHandler(getPermissionController),
    );

    return router;
}

export default createAdminPermissionsRouter;