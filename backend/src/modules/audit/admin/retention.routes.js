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
    listAdministratorRetentionPoliciesController,
    getAdministratorRetentionPolicyController,
    createAdministratorRetentionPolicyController,
    updateAdministratorRetentionPolicyController,
    changeAdministratorRetentionPolicyStatusController,
    listAdministratorRetentionCandidatesController,
    countAdministratorRetentionCandidatesController,
    getAdministratorRetentionStatisticsController,
} from './retention.controller.js';

import {
    administratorRetentionListValidation,
    administratorRetentionDetailValidation,
    administratorRetentionCreateValidation,
    administratorRetentionUpdateValidation,
    administratorRetentionStatusValidation,
    administratorRetentionCandidatesValidation,
    administratorRetentionCandidateCountValidation,
    administratorRetentionStatisticsValidation,
} from './retention.validation.js';

/**
 * Administrator retention policy management.
 *
 * Mounted beneath /api/v1/admin/audit.
 *
 * Read operations require audit.read.all.
 * Management operations require audit.manage.all.
 *
 * Policy creation and configuration changes are
 * protected by the sensitive management boundary.
 *
 * Policy activation enables candidate review only.
 * It does not authorize deletion or anonymization.
 *
 * Customer and public access are not supported.
 */
export const ADMINISTRATOR_RETENTION_ROUTES =
    Object.freeze([
        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/retention/policies',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorRetentionListValidation,
            controller: listAdministratorRetentionPoliciesController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/retention/statistics',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorRetentionStatisticsValidation,
            controller: getAdministratorRetentionStatisticsController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/retention/policies/:resourceType/candidates/count',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorRetentionCandidateCountValidation,
            controller: countAdministratorRetentionCandidatesController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/retention/policies/:resourceType/candidates',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorRetentionCandidatesValidation,
            controller: listAdministratorRetentionCandidatesController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.GET,
            path: '/retention/policies/:resourceType',
            access: AUDIT_ROUTE_ACCESS.READ,
            bodyMode: AUDIT_ROUTE_BODY.NONE,
            validation: administratorRetentionDetailValidation,
            controller: getAdministratorRetentionPolicyController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.POST,
            path: '/retention/policies',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorRetentionCreateValidation,
            controller: createAdministratorRetentionPolicyController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/retention/policies/:resourceType/status',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorRetentionStatusValidation,
            controller: changeAdministratorRetentionPolicyStatusController,
        }),

        Object.freeze({
            method: AUDIT_ROUTE_METHOD.PATCH,
            path: '/retention/policies/:resourceType',
            access: AUDIT_ROUTE_ACCESS.MUTATION,
            bodyMode: AUDIT_ROUTE_BODY.JSON,
            validation: administratorRetentionUpdateValidation,
            controller: updateAdministratorRetentionPolicyController,
        }),
    ]);

/**
 * Create the administrator retention router.
 *
 * The central interface resolves the authenticated
 * administrator session.
 *
 * The shared audit route factory applies actor,
 * permission, CSRF, rate-limit, validation and
 * asynchronous error-handling middleware.
 *
 * The service layer remains responsible for fresh
 * authorization, sensitive reauthentication,
 * transactional policy changes and audit recording.
 */
export function createAdministratorRetentionRouter() {
    return createAuditRouter({
        actorType: AUDIT_ROUTE_ACTOR.ADMINISTRATOR,
        routes: ADMINISTRATOR_RETENTION_ROUTES,
    });
}

export default createAdministratorRetentionRouter;