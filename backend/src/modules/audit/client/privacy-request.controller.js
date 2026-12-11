import {
    getCustomerPrivacyRequests,
    getCustomerPrivacyRequest,
    submitCustomerPrivacyRequest,
    cancelCustomerPrivacyRequest,
} from '../privacy-customer.service.js';

import {
    getAuditControllerAuth,
    getAuditRequestContext,
    getAuditValidatedInput,
    getAuditPublicId,
    sendAuditCollection,
    sendAuditResult,
    sendAuditCreated,
} from '../audit-controller.utils.js';

/**
 * Customer privacy request HTTP controllers.
 *
 * Customer identity originates exclusively from the
 * authenticated server-side session.
 *
 * Ownership enforcement and response serialization
 * remain within the customer privacy service.
 */

/**
 * List the authenticated customer's privacy requests.
 */
export async function listCustomerPrivacyRequestsController(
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

    const result = await getCustomerPrivacyRequests({
        auth,
        query,
    });

    return sendAuditCollection(
        res,
        result,
    );
}

/**
 * Retrieve an owned privacy request.
 */
export async function getCustomerPrivacyRequestController(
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

    const result = await getCustomerPrivacyRequest({
        auth,
        publicId,
    });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Submit a privacy request for the authenticated customer.
 *
 * Only the request type and description are accepted
 * as customer-controlled service input.
 */
export async function submitCustomerPrivacyRequestController(
    req,
    res,
) {
    const {
        auth,
        requestId,
    } = getAuditRequestContext(
        req,
        'client',
    );

    const {
        requestType,
        description,
    } = getAuditValidatedInput(
        req,
        'body',
    );

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await submitCustomerPrivacyRequest({
        auth,
        input: {
            requestType,
            description,
        },
        requestId,
    });

    return sendAuditCreated(
        res,
        result,
    );
}

/**
 * Cancel an eligible owned privacy request.
 *
 * The validated body must be empty.
 * No customer-supplied ownership identifier or target
 * status is accepted.
 */
export async function cancelCustomerPrivacyRequestController(
    req,
    res,
) {
    const {
        auth,
        requestId,
    } = getAuditRequestContext(
        req,
        'client',
    );

    const publicId = getAuditPublicId(req);

    getAuditValidatedInput(
        req,
        'body',
    );

    getAuditValidatedInput(
        req,
        'query',
    );

    const result = await cancelCustomerPrivacyRequest({
        auth,
        publicId,
        requestId,
    });

    return sendAuditResult(
        res,
        result,
    );
}
