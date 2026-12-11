import {
    getAdministratorPrivacyRequests,
    getAdministratorPrivacyRequest,
    assignAdministratorPrivacyRequest,
    updateAdministratorPrivacyDeadline,
    verifyAdministratorPrivacyRequest,
    transitionAdministratorPrivacyRequest,
    getAdministratorPrivacyStatistics,
} from '../privacy-admin.service.js';

import {
    getAuditControllerAuth,
    getAuditValidatedInput,
    getAuditPublicId,
    getAuditMutationContext,
    sendAuditCollection,
    sendAuditResult,
} from '../audit-controller.utils.js';

/**
 * Administrator privacy request HTTP controllers.
 *
 * Controllers accept validated inputs and trusted
 * authentication context only.
 *
 * Identity verification, authorization, reauthentication,
 * request state transitions and audit recording remain
 * the responsibility of the privacy service layer.
 */

/**
 * List privacy requests.
 */
export async function listAdministratorPrivacyRequestsController(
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

    const result = await getAdministratorPrivacyRequests({
        auth,
        query,
    });

    return sendAuditCollection(
        res,
        result,
    );
}

/**
 * Retrieve an individual privacy request.
 */
export async function getAdministratorPrivacyRequestController(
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

    const result = await getAdministratorPrivacyRequest({
        auth,
        publicId,
    });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Assign a privacy request to an eligible administrator.
 */
export async function assignAdministratorPrivacyRequestController(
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

    const {
        administratorId,
    } = getAuditValidatedInput(
        req,
        'body',
    );

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await assignAdministratorPrivacyRequest({
        auth,
        publicId,
        administratorId,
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

/**
 * Update a privacy request deadline.
 */
export async function updateAdministratorPrivacyDeadlineController(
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

    const {
        dueAt,
    } = getAuditValidatedInput(
        req,
        'body',
    );

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await updateAdministratorPrivacyDeadline({
        auth,
        publicId,
        dueAt,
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

/**
 * Record an administrator's identity verification confirmation.
 *
 * The confirmation represents a completed manual review.
 * This controller does not independently verify documents
 * or establish the requester's real-world identity.
 */
export async function verifyAdministratorPrivacyRequestController(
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

    const {
        identityVerificationConfirmed,
    } = getAuditValidatedInput(
        req,
        'body',
    );

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await verifyAdministratorPrivacyRequest({
        auth,
        publicId,
        identityVerificationConfirmed,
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

/**
 * Transition a privacy request to an allowed status.
 *
 * Completion and legal retention confirmations remain
 * explicit inputs to the existing service policies.
 *
 * No automatic deletion or anonymization is performed.
 */
export async function transitionAdministratorPrivacyRequestController(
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

    const {
        nextStatus,
        manualReviewConfirmed,
        legalRetentionReviewConfirmed,
    } = getAuditValidatedInput(
        req,
        'body',
    );

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await transitionAdministratorPrivacyRequest({
        auth,
        publicId,
        nextStatus,
        manualReviewConfirmed,
        legalRetentionReviewConfirmed,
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

/**
 * Retrieve privacy request statistics.
 */
export async function getAdministratorPrivacyStatisticsController(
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

    const result = await getAdministratorPrivacyStatistics({
        auth,
        query,
    });

    return sendAuditResult(
        res,
        result,
    );
}
