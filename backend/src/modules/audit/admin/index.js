import {
    AUDIT_ROUTE_ACTOR,
} from '../audit-route.policy.js';

import {
    createAuditRouter,
} from '../audit-route.factory.js';

import {
    ADMINISTRATOR_AUDIT_LOG_ROUTES,
} from './audit.routes.js';

import {
    ADMINISTRATOR_SECURITY_EVENT_ROUTES,
} from './security-event.routes.js';

import {
    ADMINISTRATOR_PRIVACY_REQUEST_ROUTES,
} from './privacy-request.routes.js';

import {
    ADMINISTRATOR_RETENTION_ROUTES,
} from './retention.routes.js';

/**
 * Complete administrator audit module manifest.
 *
 * The central administrator interface mounts this
 * module beneath /api/v1/admin/audit.
 *
 * Audit activity: 3 endpoints.
 * Security events: 4 endpoints.
 * Privacy requests: 7 endpoints.
 * Retention policies: 8 endpoints.
 *
 * Total: 22 endpoints.
 */
export const ADMINISTRATOR_AUDIT_MODULE_ROUTES =
    Object.freeze([
        ...ADMINISTRATOR_AUDIT_LOG_ROUTES,
        ...ADMINISTRATOR_SECURITY_EVENT_ROUTES,
        ...ADMINISTRATOR_PRIVACY_REQUEST_ROUTES,
        ...ADMINISTRATOR_RETENTION_ROUTES,
    ]);

/**
 * Create the complete administrator audit router.
 *
 * All definitions are passed through one shared
 * factory so duplicate detection and route ordering
 * apply across the entire administrator module.
 *
 * Authentication, permissions, CSRF protection,
 * rate limiting and request validation remain
 * enforced by the shared route infrastructure.
 *
 * Sensitive operations additionally require
 * service-level authorization and reauthentication.
 *
 * Retention operations remain review-only.
 */
export function createAdministratorAuditRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.ADMINISTRATOR,
        routes: ADMINISTRATOR_AUDIT_MODULE_ROUTES,
    });
}

export default createAdministratorAuditRouter;