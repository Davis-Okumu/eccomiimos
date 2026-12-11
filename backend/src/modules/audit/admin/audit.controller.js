import {
    getAdministratorAuditLogs,
    getAdministratorAuditLog,
    getAdministratorAuditStatistics,
} from '../audit-query.service.js';

import {
    getAuditControllerAuth,
    getAuditValidatedInput,
    getAuditPublicId,
    sendAuditCollection,
    sendAuditResult,
} from '../audit-controller.utils.js';

/**
 * Administrator audit HTTP controllers.
 *
 * These controllers expose read-only audit operations.
 * Authorization, filtering, serialization and database
 * access remain within the audit query service.
 */

/**
 * List audit records available to an authorized
 * administrator.
 */
export async function listAdministratorAuditLogsController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    const query = getAuditValidatedInput(
        req,
        'query',
    );

    const result = await getAdministratorAuditLogs({
        auth,
        query,
    });

    return sendAuditCollection(
        res,
        result,
    );
}

/**
 * Retrieve an individual audit record by its validated
 * public identifier.
 */
export async function getAdministratorAuditLogController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    const publicId = getAuditPublicId(req);

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await getAdministratorAuditLog({
        auth,
        publicId,
    });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Retrieve bounded aggregate audit statistics.
 *
 * Date range restrictions and administrator permissions
 * are enforced by the validation and service layers.
 */
export async function getAdministratorAuditStatisticsController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    const query = getAuditValidatedInput(
        req,
        'query',
    );

    const result = await getAdministratorAuditStatistics({
        auth,
        query,
    });

    return sendAuditResult(
        res,
        result,
    );
}
