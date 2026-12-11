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
    listAdministratorSecurityEventsController,
    getAdministratorSecurityEventController,
    getAdministratorSecurityEventStatisticsController,
    resolveAdministratorSecurityEventController,
} from './security-event.controller.js';

import {
    administratorSecurityEventListValidation,
    administratorSecurityEventDetailValidation,
    administratorSecurityEventStatisticsValidation,
    administratorSecurityEventResolveValidation,
} from './security-event.validation.js';

/**
 * Administrator security event endpoints.
 *
 * Mounted beneath /api/v1/admin/audit.
 *
 * Read operations require audit.read.all.
 * Resolution requires audit.manage.all.
 *
 * Resolution is delegated to the management service,
 * which enforces fresh authorization, password and MFA
 * verification, transactional state changes and auditing.
 *
 * No customer or public access is provided.
 */
export const ADMINISTRATOR_SECURITY_EVENT_ROUTES =
    Object.freeze([
        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/security-events',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorSecurityEventListValidation,
            controller: listAdministratorSecurityEventsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/security-events/statistics',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorSecurityEventStatisticsValidation,
            controller: getAdministratorSecurityEventStatisticsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/security-events/:publicId',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorSecurityEventDetailValidation,
            controller: getAdministratorSecurityEventController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/security-events/:publicId/resolve',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorSecurityEventResolveValidation,
            controller: resolveAdministratorSecurityEventController,
        }),
    ]);

/**
 * Create an independent administrator security event router.
 *
 * Central administrator routing supplies session resolution,
 * authentication and CSRF protection.
 *
 * The shared audit route factory supplies route-specific
 * permission enforcement, validation and error handling.
 */
export function createAdministratorSecurityEventRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.ADMINISTRATOR,
        routes: ADMINISTRATOR_SECURITY_EVENT_ROUTES,
    });
}

export default createAdministratorSecurityEventRouter;