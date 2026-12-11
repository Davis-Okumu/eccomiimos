import {
    listRolesForManagement,
    getManagedRole,
    createManagedRole,
    updateManagedRole,
    archiveManagedRole,
    restoreManagedRole,
    setManagedRoleStatus,
    getManagedRoleAssignedAccounts,
    getManagedRoleAssignmentHistory,
} from '../roles.service.js';

import {
    getManagedAccountRoles,
    getManagedAccountPermissions,
    assignManagedAccountRole,
    revokeManagedAccountRole,
    updateManagedAccountRoleExpiry,
    getManagedAccountRoleHistory,
} from '../role-assignment.service.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../../utils/response.utils.js';

/**
 * Administrative RBAC HTTP controllers.
 *
 * Controllers consume validated request values only.
 * Business authorization, credential verification,
 * transaction management and audit recording remain
 * within the shared access-control services.
 */

function requestContext(req) {
    return {
        auth: req.auth,
        requestId: req.id,
    };
}

function mutationCredentials(body) {
    return {
        reason: body.reason,
        currentPassword: body.currentPassword,
        code: body.code,
    };
}

function roleIdentity(req) {
    return {
        scope: req.validated.params.scope,
        publicId: req.validated.params.rolePublicId,
    };
}

function accountIdentity(req) {
    return {
        scope: req.validated.params.scope,
        accountPublicId:
            req.validated.params.accountPublicId,
    };
}

function roleMutationOptions(req) {
    const body = req.validated.body;

    return {
        ...requestContext(req),
        ...roleIdentity(req),
        ...mutationCredentials(body),
        rowVersion: body.rowVersion,
    };
}

function accountMutationOptions(req) {
    return {
        ...requestContext(req),
        ...accountIdentity(req),
        ...mutationCredentials(req.validated.body),
    };
}

function sendCollection(res, result) {
    return sendPaginated(
        res,
        result.items,
        result.pagination,
    );
}

export async function listRolesController(req, res) {
    const result = await listRolesForManagement({
        auth: req.auth,
        scope: req.validated.params.scope,
        ...req.validated.query,
    });

    return sendCollection(res, result);
}

export async function getRoleController(req, res) {
    const result = await getManagedRole({
        auth: req.auth,
        ...roleIdentity(req),
    });

    return sendSuccess(res, result);
}

export async function createRoleController(req, res) {
    const body = req.validated.body;

    const result = await createManagedRole({
        ...requestContext(req),
        scope: req.validated.params.scope,
        ...mutationCredentials(body),
        roleCode: body.code,
        name: body.name,
        description: body.description ?? null,
    });

    return sendCreated(res, result);
}

export async function updateRoleController(req, res) {
    const body = req.validated.body;

    const result = await updateManagedRole({
        ...roleMutationOptions(req),
        name: body.name,
        description: body.description,
    });

    return sendSuccess(res, result);
}

export async function archiveRoleController(req, res) {
    const result = await archiveManagedRole(
        roleMutationOptions(req),
    );

    return sendSuccess(res, result);
}

export async function restoreRoleController(req, res) {
    const result = await restoreManagedRole(
        roleMutationOptions(req),
    );

    return sendSuccess(res, result);
}

export async function setRoleStatusController(req, res) {
    const result = await setManagedRoleStatus({
        ...roleMutationOptions(req),
        active: req.validated.body.active,
    });

    return sendSuccess(res, result);
}

export async function getRoleAssignedAccountsController(
    req,
    res,
) {
    const result = await getManagedRoleAssignedAccounts({
        auth: req.auth,
        ...roleIdentity(req),
        ...req.validated.query,
    });

    return sendCollection(res, result);
}

export async function getRoleAssignmentHistoryController(
    req,
    res,
) {
    const result = await getManagedRoleAssignmentHistory({
        auth: req.auth,
        ...roleIdentity(req),
        ...req.validated.query,
    });

    return sendCollection(res, result);
}

export async function getAccountRolesController(req, res) {
    const result = await getManagedAccountRoles({
        auth: req.auth,
        ...accountIdentity(req),
    });

    return sendSuccess(res, result);
}

export async function getAccountPermissionsController(
    req,
    res,
) {
    const result = await getManagedAccountPermissions({
        auth: req.auth,
        ...accountIdentity(req),
    });

    return sendSuccess(res, result);
}

export async function assignAccountRoleController(req, res) {
    const body = req.validated.body;

    const result = await assignManagedAccountRole({
        ...accountMutationOptions(req),
        rolePublicId: body.rolePublicId,
        expiresAt: body.expiresAt ?? null,
    });

    return sendCreated(res, result);
}

export async function revokeAccountRoleController(req, res) {
    const result = await revokeManagedAccountRole({
        ...accountMutationOptions(req),
        rolePublicId: req.validated.params.rolePublicId,
    });

    return sendSuccess(res, result);
}

export async function updateAccountRoleExpiryController(
    req,
    res,
) {
    const result = await updateManagedAccountRoleExpiry({
        ...accountMutationOptions(req),
        rolePublicId: req.validated.params.rolePublicId,
        expiresAt: req.validated.body.expiresAt,
    });

    return sendSuccess(res, result);
}

export async function getAccountRoleHistoryController(
    req,
    res,
) {
    const result = await getManagedAccountRoleHistory({
        auth: req.auth,
        ...accountIdentity(req),
        ...req.validated.query,
    });

    return sendCollection(res, result);
}