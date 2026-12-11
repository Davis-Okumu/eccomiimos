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
    roleScopeParamsSchema,
    roleParamsSchema,
    listRolesQuerySchema,
    createRoleBodySchema,
    updateRoleBodySchema,
    archiveRoleBodySchema,
    restoreRoleBodySchema,
    setRoleStatusBodySchema,
    roleAssignedAccountsQuerySchema,
    roleAssignmentHistoryQuerySchema,
    accountRolesParamsSchema,
    accountRoleParamsSchema,
    assignAccountRoleBodySchema,
    revokeAccountRoleBodySchema,
    updateAccountRoleExpiryBodySchema,
    accountRoleHistoryQuerySchema,
} from './roles.validation.js';

import {
    listRolesController,
    getRoleController,
    createRoleController,
    updateRoleController,
    archiveRoleController,
    restoreRoleController,
    setRoleStatusController,
    getRoleAssignedAccountsController,
    getRoleAssignmentHistoryController,
    getAccountRolesController,
    getAccountPermissionsController,
    assignAccountRoleController,
    revokeAccountRoleController,
    updateAccountRoleExpiryController,
    getAccountRoleHistoryController,
} from './roles.controller.js';

/**
 * Mounted exclusively under the authenticated
 * administrator interface at /admin/roles.
 *
 * Session resolution and trusted-origin checks are
 * supplied by the parent administrator interface.
 */

export function createAdminRolesRouter() {
    const router = Router();

    router.use(requireAdministrator);
    router.use(requireFullyAuthenticated);
    router.use(requireCsrf);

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

    const readPermissions = requirePermission(
        'permissions',
        'read',
        'all',
    );

    const mutationMiddleware = [
        sensitiveOperationRateLimiter,
        requireJson,
        manageRoles,
    ];

    // Account routes are declared before role detail routes.

    router.get(
        '/:scope/accounts/:accountPublicId/roles',
        readRoles,
        validateRequest({
            params: accountRolesParamsSchema,
        }),
        asyncHandler(getAccountRolesController),
    );

    router.get(
        '/:scope/accounts/:accountPublicId/permissions',
        readRoles,
        readPermissions,
        validateRequest({
            params: accountRolesParamsSchema,
        }),
        asyncHandler(getAccountPermissionsController),
    );

    router.get(
        '/:scope/accounts/:accountPublicId/history',
        readRoles,
        validateRequest({
            params: accountRolesParamsSchema,
            query: accountRoleHistoryQuerySchema,
        }),
        asyncHandler(getAccountRoleHistoryController),
    );

    router.post(
        '/:scope/accounts/:accountPublicId/roles',
        ...mutationMiddleware,
        validateRequest({
            params: accountRolesParamsSchema,
            body: assignAccountRoleBodySchema,
        }),
        asyncHandler(assignAccountRoleController),
    );

    router.post(
        '/:scope/accounts/:accountPublicId/roles/:rolePublicId/revoke',
        ...mutationMiddleware,
        validateRequest({
            params: accountRoleParamsSchema,
            body: revokeAccountRoleBodySchema,
        }),
        asyncHandler(revokeAccountRoleController),
    );

    router.patch(
        '/:scope/accounts/:accountPublicId/roles/:rolePublicId/expiry',
        ...mutationMiddleware,
        validateRequest({
            params: accountRoleParamsSchema,
            body: updateAccountRoleExpiryBodySchema,
        }),
        asyncHandler(updateAccountRoleExpiryController),
    );

    // Role management.

    router.get(
        '/:scope',
        readRoles,
        validateRequest({
            params: roleScopeParamsSchema,
            query: listRolesQuerySchema,
        }),
        asyncHandler(listRolesController),
    );

    router.post(
        '/:scope',
        ...mutationMiddleware,
        validateRequest({
            params: roleScopeParamsSchema,
            body: createRoleBodySchema,
        }),
        asyncHandler(createRoleController),
    );

    router.get(
        '/:scope/:rolePublicId/accounts',
        readRoles,
        validateRequest({
            params: roleParamsSchema,
            query: roleAssignedAccountsQuerySchema,
        }),
        asyncHandler(getRoleAssignedAccountsController),
    );

    router.get(
        '/:scope/:rolePublicId/history',
        readRoles,
        validateRequest({
            params: roleParamsSchema,
            query: roleAssignmentHistoryQuerySchema,
        }),
        asyncHandler(getRoleAssignmentHistoryController),
    );

    router.get(
        '/:scope/:rolePublicId',
        readRoles,
        validateRequest({
            params: roleParamsSchema,
        }),
        asyncHandler(getRoleController),
    );

    router.patch(
        '/:scope/:rolePublicId',
        ...mutationMiddleware,
        validateRequest({
            params: roleParamsSchema,
            body: updateRoleBodySchema,
        }),
        asyncHandler(updateRoleController),
    );

    router.post(
        '/:scope/:rolePublicId/archive',
        ...mutationMiddleware,
        validateRequest({
            params: roleParamsSchema,
            body: archiveRoleBodySchema,
        }),
        asyncHandler(archiveRoleController),
    );

    router.post(
        '/:scope/:rolePublicId/restore',
        ...mutationMiddleware,
        validateRequest({
            params: roleParamsSchema,
            body: restoreRoleBodySchema,
        }),
        asyncHandler(restoreRoleController),
    );

    router.patch(
        '/:scope/:rolePublicId/status',
        ...mutationMiddleware,
        validateRequest({
            params: roleParamsSchema,
            body: setRoleStatusBodySchema,
        }),
        asyncHandler(setRoleStatusController),
    );

    return router;
}

export default createAdminRolesRouter;