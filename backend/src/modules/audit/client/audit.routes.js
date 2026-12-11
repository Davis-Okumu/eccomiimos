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
    listCustomerAuditLogsController,
    getCustomerAuditLogController,
} from './audit.controller.js';

import {
    customerAuditListValidation,
    customerAuditDetailValidation,
} from './audit.validation.js';

/**
 * Customer-owned audit log endpoints.
 *
 * Mounted beneath /api/v1/client/audit.
 *
 * Every operation requires clients.read.own.
 * Record ownership is enforced by the service layer.
 *
 * Administrator logs, security events and retention
 * operations are not exposed through this router.
 */
export const CUSTOMER_AUDIT_LOG_ROUTES =
    Object.freeze([
        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/logs',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: customerAuditListValidation,
            controller: listCustomerAuditLogsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/logs/:publicId',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: customerAuditDetailValidation,
            controller: getCustomerAuditLogController,
        }),
    ]);

/**
 * Create an independent customer audit log router.
 *
 * Session resolution is performed by the central
 * customer interface before module routing.
 */
export function createCustomerAuditLogRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.CUSTOMER,
        routes: CUSTOMER_AUDIT_LOG_ROUTES,
    });
}

export default createCustomerAuditLogRouter;