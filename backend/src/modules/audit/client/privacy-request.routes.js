import {
    AUDIT_ROUTE_ACTOR,
    AUDIT_ROUTE_ACCESS,
    AUDIT_ROUTE_METHOD,
    AUDIT_ROUTE_BODY,
} from '../audit-route.policy.js';

import {
    createAuditRouter,
} from '../audit-route.factory.js';

import {
    listCustomerPrivacyRequestsController,
    getCustomerPrivacyRequestController,
    submitCustomerPrivacyRequestController,
    cancelCustomerPrivacyRequestController,
} from './privacy-request.controller.js';

import {
    customerPrivacyListValidation,
    customerPrivacyDetailValidation,
    customerPrivacySubmitValidation,
    customerPrivacyCancelValidation,
} from './privacy-request.validation.js';

/**
 * Customer-owned privacy request operations.
 *
 * Mounted beneath /api/v1/client/audit.
 *
 * Read operations require clients.read.own.
 * Mutations require clients.update.own.
 *
 * Ownership is derived exclusively from the
 * authenticated customer context.
 *
 * Customers cannot assign administrators, verify
 * requests, change processing deadlines or select
 * arbitrary request statuses.
 */
export const CUSTOMER_PRIVACY_REQUEST_ROUTES =
    Object.freeze([
        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/privacy-requests',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: customerPrivacyListValidation,
            controller: listCustomerPrivacyRequestsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/privacy-requests/:publicId',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: customerPrivacyDetailValidation,
            controller: getCustomerPrivacyRequestController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.POST,
            path: '/privacy-requests',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: customerPrivacySubmitValidation,
            controller: submitCustomerPrivacyRequestController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/privacy-requests/:publicId/cancel',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.OPTIONAL_EMPTY_JSON,
            validation: customerPrivacyCancelValidation,
            controller: cancelCustomerPrivacyRequestController,
        }),
    ]);

/**
 * Create the customer privacy request router.
 *
 * Central routing resolves the customer session.
 * The shared factory applies the customer permission
 * boundary and request validation.
 *
 * The service layer enforces persisted ownership and
 * cancellation eligibility.
 */
export function createCustomerPrivacyRequestRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.CUSTOMER,
        routes: CUSTOMER_PRIVACY_REQUEST_ROUTES,
    });
}

export default createCustomerPrivacyRequestRouter;