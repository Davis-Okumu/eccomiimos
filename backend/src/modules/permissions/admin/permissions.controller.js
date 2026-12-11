import {
    listPermissionsForManagement,
    getManagedPermission,
    getManagedRolePermissions,
    grantManagedRolePermission,
    revokeManagedRolePermission,
    getManagedRolePermissionHistory,
} from '../permissions.service.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../../utils/response.utils.js';

/**
 * Administrative permission catalogue and
 * role-permission relationship controllers.
 */

function roleIdentity(req) {
    return {
        scope: req.validated.params.scope,
        rolePublicId: req.validated.params.rolePublicId,
    };
}

function permissionMutationOptions(req) {
    const body = req.validated.body;

    return {
        auth: req.auth,
        requestId: req.id,
        ...roleIdentity(req),
        permissionPublicId:
            req.validated.params.permissionPublicId,
        rowVersion: body.rowVersion,
        reason: body.reason,
        currentPassword: body.currentPassword,
        code: body.code,
    };
}

export async function listPermissionsController(req, res) {
    const result = await listPermissionsForManagement({
        auth: req.auth,
        scope: req.validated.params.scope,
        ...req.validated.query,
    });

    return sendPaginated(
        res,
        result.items,
        result.pagination,
    );
}

export async function getPermissionController(req, res) {
    const result = await getManagedPermission({
        auth: req.auth,
        scope: req.validated.params.scope,
        publicId:
            req.validated.params.permissionPublicId,
    });

    return sendSuccess(res, result);
}

export async function getRolePermissionsController(req, res) {
    const result = await getManagedRolePermissions({
        auth: req.auth,
        ...roleIdentity(req),
    });

    return sendSuccess(res, result);
}

export async function grantRolePermissionController(
    req,
    res,
) {
    const result = await grantManagedRolePermission(
        permissionMutationOptions(req),
    );

    return sendCreated(res, result);
}

export async function revokeRolePermissionController(
    req,
    res,
) {
    const result = await revokeManagedRolePermission(
        permissionMutationOptions(req),
    );

    return sendSuccess(res, result);
}

export async function getRolePermissionHistoryController(
    req,
    res,
) {
    const result = await getManagedRolePermissionHistory({
        auth: req.auth,
        ...roleIdentity(req),
        ...req.validated.query,
    });

    return sendPaginated(
        res,
        result.items,
        result.pagination,
    );
}