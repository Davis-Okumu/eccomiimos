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
    listAdministratorAuditLogsController,
    getAdministratorAuditLogController,
    getAdministratorAuditStatisticsController,
} from './audit.controller.js';

import {
    administratorAuditListValidation,
    administratorAuditDetailValidation,
    administratorAuditStatisticsValidation,
} from './audit.validation.js';

/**
 * Administrator audit log endpoints.
 *
 * Mounted beneath /api/v1/admin/audit.
 *
 * Every operation requires audit.read.all.
 * Audit records remain read-only.
 */
export const ADMINISTRATOR_AUDIT_LOG_ROUTES =
    Object.freeze([
        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/logs',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorAuditListValidation,
            controller: listAdministratorAuditLogsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/logs/statistics',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorAuditStatisticsValidation,
            controller: getAdministratorAuditStatisticsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/logs/:publicId',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorAuditDetailValidation,
            controller: getAdministratorAuditLogController,
        }),
    ]);

/**
 * Create an independent administrator audit log router.
 *
 * Session resolution is performed by the central
 * administrator interface before module routing.
 */
export function createAdministratorAuditLogRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.ADMINISTRATOR,
        routes: ADMINISTRATOR_AUDIT_LOG_ROUTES,
    });
}

export default createAdministratorAuditLogRouter;