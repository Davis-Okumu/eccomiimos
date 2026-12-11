import {
    getManagedSecurityEvents,
    getManagedSecurityEvent,
    getManagedSecurityStatistics,
    resolveManagedSecurityEvent,
} from '../security-event.service.js';

import {
    getAuditControllerAuth,
    getAuditValidatedInput,
    getAuditPublicId,
    getAuditMutationContext,
    splitAuditListQuery,
    sendAuditCollection,
    sendAuditResult,
} from '../audit-controller.utils.js';

/**
 * Administrator security event HTTP controllers.
 *
 * Security event management is administrator-only.
 *
 * Authentication, current permissions, reauthentication,
 * event state validation, database transactions and audit
 * recording remain within the established service layer.
 */

/**
 * List managed security events.
 *
 * Separate pagination values from the validated
 * security event filters.
 */
export async function listAdministratorSecurityEventsController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    const {
        pagination,
        filters,
    } = splitAuditListQuery(req);

    const result = await getManagedSecurityEvents({
        auth,
        filters,
        page: pagination.page,
        limit: pagination.limit,
    });

    return sendAuditCollection(
        res,
        result,
    );
}

/**
 * Retrieve an individual security event.
 *
 * The public identifier is obtained exclusively from
 * validated route parameters.
 */
export async function getAdministratorSecurityEventController(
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

    const result = await getManagedSecurityEvent({
        auth,
        publicId,
    });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Retrieve security event statistics.
 *
 * The reporting interval is validated before the
 * controller executes and remains bounded by the
 * service and repository policies.
 */
export async function getAdministratorSecurityEventStatisticsController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    const {
        from,
        to,
    } = getAuditValidatedInput(
        req,
        'query',
    );

    const result = await getManagedSecurityStatistics({
        auth,
        from,
        to,
    });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Resolve an existing security event.
 *
 * The administrator identity and request metadata
 * originate from the trusted server context.
 *
 * The reason code, current password and MFA code
 * originate from the validated mutation body.
 *
 * The service performs fresh credential verification,
 * permission checks, transactional event resolution
 * and mandatory audit recording.
 */
export async function resolveAdministratorSecurityEventController(
    req,
    res,
) {
    const {
        auth,
        reasonCode,
        currentPassword,
        code,
        requestId,
        ipAddress,
    } = getAuditMutationContext(req);

    const publicId = getAuditPublicId(req);

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await resolveManagedSecurityEvent({
        auth,
        publicId,
        reasonCode,
        currentPassword,
        code,
        requestId,
        ipAddress,
    });

    return sendAuditResult(
        res,
        result,
    );
}
