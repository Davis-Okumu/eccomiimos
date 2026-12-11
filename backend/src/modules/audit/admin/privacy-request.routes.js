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
    listAdministratorPrivacyRequestsController,
    getAdministratorPrivacyRequestController,
    getAdministratorPrivacyStatisticsController,
    assignAdministratorPrivacyRequestController,
    updateAdministratorPrivacyDeadlineController,
    verifyAdministratorPrivacyRequestController,
    transitionAdministratorPrivacyRequestController,
} from './privacy-request.controller.js';

import {
    administratorPrivacyListValidation,
    administratorPrivacyDetailValidation,
    administratorPrivacyStatisticsValidation,
    administratorPrivacyAssignValidation,
    administratorPrivacyDeadlineValidation,
    administratorPrivacyVerifyValidation,
    administratorPrivacyTransitionValidation,
} from './privacy-request.validation.js';

/**
 * Administrator privacy request management.
 *
 * Mounted beneath /api/v1/admin/audit.
 *
 * Read operations require audit.read.all.
 * Management operations require audit.manage.all.
 *
 * Sensitive management operations delegate password
 * verification, fresh MFA verification, transactional
 * authorization and audit recording to the service layer.
 *
 * Completing a privacy request does not automatically
 * delete, anonymize or export customer information.
 */
export const ADMINISTRATOR_PRIVACY_REQUEST_ROUTES =
    Object.freeze([
        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/privacy-requests',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorPrivacyListValidation,
            controller: listAdministratorPrivacyRequestsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/privacy-requests/statistics',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorPrivacyStatisticsValidation,
            controller: getAdministratorPrivacyStatisticsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/privacy-requests/:publicId',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorPrivacyDetailValidation,
            controller: getAdministratorPrivacyRequestController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/privacy-requests/:publicId/assign',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorPrivacyAssignValidation,
            controller: assignAdministratorPrivacyRequestController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/privacy-requests/:publicId/deadline',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorPrivacyDeadlineValidation,
            controller: updateAdministratorPrivacyDeadlineController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/privacy-requests/:publicId/verify',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorPrivacyVerifyValidation,
            controller: verifyAdministratorPrivacyRequestController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/privacy-requests/:publicId/status',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorPrivacyTransitionValidation,
            controller: transitionAdministratorPrivacyRequestController,
        }),
    ]);

/**
 * Create the administrator privacy request router.
 *
 * Central routing resolves the administrator session.
 * The shared route factory applies authentication,
 * permissions, CSRF, validation and error handling.
 */
export function createAdministratorPrivacyRequestRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.ADMINISTRATOR,
        routes: ADMINISTRATOR_PRIVACY_REQUEST_ROUTES,
    });
}

export default createAdministratorPrivacyRequestRouter;