import {
    AUDIT_ROUTE_ACTOR,
} from '../audit-route.policy.js';

import {
    createAuditRouter,
} from '../audit-route.factory.js';

import {
    CUSTOMER_AUDIT_LOG_ROUTES,
} from './audit.routes.js';

import {
    CUSTOMER_PRIVACY_REQUEST_ROUTES,
} from './privacy-request.routes.js';

/**
 * Complete customer audit module manifest.
 *
 * The central customer interface mounts this
 * module beneath /api/v1/client/audit.
 *
 * Own audit activity: 2 endpoints.
 * Own privacy requests: 4 endpoints.
 *
 * Total: 6 endpoints.
 *
 * Administrator audit records, security events
 * and retention policies are not exposed.
 */
export const CUSTOMER_AUDIT_MODULE_ROUTES =
    Object.freeze([
        ...CUSTOMER_AUDIT_LOG_ROUTES,
        ...CUSTOMER_PRIVACY_REQUEST_ROUTES,
    ]);

/**
 * Create the complete customer audit router.
 *
 * The shared route factory enforces the customer
 * actor and existing customer-scoped permissions.
 *
 * Customer ownership remains enforced within
 * the service and repository layers.
 *
 * No caller-supplied customer identifier is
 * introduced by this module entry point.
 */
export function createCustomerAuditRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.CUSTOMER,
        routes: CUSTOMER_AUDIT_MODULE_ROUTES,
    });
}

export default createCustomerAuditRouter;