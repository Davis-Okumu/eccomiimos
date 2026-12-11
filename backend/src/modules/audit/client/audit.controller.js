import {
    getCustomerAuditLogs,
    getCustomerAuditLog,
} from '../audit-query.service.js';

import {
    getAuditControllerAuth,
    getAuditValidatedInput,
    getAuditPublicId,
    sendAuditCollection,
    sendAuditResult,
} from '../audit-controller.utils.js';

/**
 * Customer personal activity HTTP controllers.
 *
 * Customer identity is obtained exclusively from the
 * authenticated server session.
 *
 * The service layer enforces ownership and returns only
 * the customer-safe audit projection.
 */

/**
 * List the authenticated customer's personal activity.
 */
export async function listCustomerAuditLogsController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'client',
    );

    const query = getAuditValidatedInput(
        req,
        'query',
    );

    const result = await getCustomerAuditLogs({
        auth,
        query,
    });

    return sendAuditCollection(
        res,
        result,
    );
}

/**
 * Retrieve an individual activity record belonging to
 * the authenticated customer.
 */
export async function getCustomerAuditLogController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'client',
    );

    const publicId = getAuditPublicId(req);

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await getCustomerAuditLog({
        auth,
        publicId,
    });

    return sendAuditResult(
        res,
        result,
    );
}
