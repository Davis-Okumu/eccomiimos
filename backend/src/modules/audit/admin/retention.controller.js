import {
    getAdministratorRetentionPolicies,
    getAdministratorRetentionPolicy,
    createAdministratorRetentionPolicy,
    updateAdministratorRetentionPolicy,
    changeAdministratorRetentionPolicyStatus,
    getAdministratorRetentionCandidates,
    getAdministratorRetentionCandidateCount,
    getAdministratorRetentionStatistics,
} from '../retention.service.js';

import {
    getAuditControllerAuth,
    getAuditValidatedInput,
    getAuditMutationContext,
    sendAuditResult,
    sendAuditCreated,
} from '../audit-controller.utils.js';

/**
 * Administrator retention management controller.
 *
 * All request inputs originate from validated sources.
 * Authentication, permissions, fresh reauthentication,
 * transaction management and audit recording remain
 * responsibilities of the retention service layer.
 *
 * Retention activation enables candidate review only.
 * No operation authorizes deletion or anonymization.
 */

function getRetentionResourceType(req) {
    const params = getAuditValidatedInput(
        req,
        'params',
    );

    if (
        typeof params.resourceType !== 'string' ||
        params.resourceType.length === 0
    ) {
        throw new TypeError(
            'Validated retention resource type is required.',
        );
    }

    return params.resourceType;
}

/**
 * List configured retention policies.
 *
 * This is a bounded, non-paginated collection.
 * Preserve the service's review and disposal flags.
 */

export async function listAdministratorRetentionPoliciesController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    getAuditValidatedInput(req, 'query');

    const result =
        await getAdministratorRetentionPolicies({
            auth,
        });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Retrieve one retention policy.
 */

export async function getAdministratorRetentionPolicyController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    getAuditValidatedInput(req, 'query');

    const resourceType =
        getRetentionResourceType(req);

    const result =
        await getAdministratorRetentionPolicy({
            auth,
            resourceType,
        });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Create an inactive retention policy.
 *
 * Activation is deliberately excluded.
 */

export async function createAdministratorRetentionPolicyController(
    req,
    res,
) {
    getAuditValidatedInput(req, 'query');

    const context =
        getAuditMutationContext(req);

    const body =
        getAuditValidatedInput(req, 'body');

    const result =
        await createAdministratorRetentionPolicy({
            auth: context.auth,

            input: {
                resourceType: body.resourceType,
                retentionDays: body.retentionDays,
                disposalMethod: body.disposalMethod,
            },

            reasonCode: context.reasonCode,
            currentPassword: context.currentPassword,
            code: context.code,
            requestId: context.requestId,
            ipAddress: context.ipAddress,
        });

    return sendAuditCreated(
        res,
        result,
    );
}

/**
 * Update an inactive retention policy.
 *
 * Resource identity is obtained exclusively
 * from validated route parameters.
 */

export async function updateAdministratorRetentionPolicyController(
    req,
    res,
) {
    getAuditValidatedInput(req, 'query');

    const context =
        getAuditMutationContext(req);

    const body =
        getAuditValidatedInput(req, 'body');

    const resourceType =
        getRetentionResourceType(req);

    const result =
        await updateAdministratorRetentionPolicy({
            auth: context.auth,

            input: {
                resourceType,
                retentionDays: body.retentionDays,
                disposalMethod: body.disposalMethod,
            },

            reasonCode: context.reasonCode,
            currentPassword: context.currentPassword,
            code: context.code,
            requestId: context.requestId,
            ipAddress: context.ipAddress,
        });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Activate or deactivate candidate review.
 *
 * Confirmation fields are administrative
 * attestations, not disposal authorization.
 */

export async function changeAdministratorRetentionPolicyStatusController(
    req,
    res,
) {
    getAuditValidatedInput(req, 'query');

    const context =
        getAuditMutationContext(req);

    const body =
        getAuditValidatedInput(req, 'body');

    const resourceType =
        getRetentionResourceType(req);

    const result =
        await changeAdministratorRetentionPolicyStatus({
            auth: context.auth,

            input: {
                resourceType,
                isActive: body.isActive,

                legalReviewConfirmed:
                    body.legalReviewConfirmed,

                legalHoldReviewConfirmed:
                    body.legalHoldReviewConfirmed,

                activationApproved:
                    body.activationApproved,
            },

            reasonCode: context.reasonCode,
            currentPassword: context.currentPassword,
            code: context.code,
            requestId: context.requestId,
            ipAddress: context.ipAddress,
        });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Retrieve a bounded batch of review candidates.
 *
 * No arbitrary offset, cutoff override or
 * physical table name is accepted.
 */

export async function listAdministratorRetentionCandidatesController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    const query =
        getAuditValidatedInput(req, 'query');

    const resourceType =
        getRetentionResourceType(req);

    const result =
        await getAdministratorRetentionCandidates({
            auth,
            resourceType,
            batchSize: query.batchSize,
        });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Count age-based retention review candidates.
 */

export async function countAdministratorRetentionCandidatesController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    getAuditValidatedInput(req, 'query');

    const resourceType =
        getRetentionResourceType(req);

    const result =
        await getAdministratorRetentionCandidateCount({
            auth,
            resourceType,
        });

    return sendAuditResult(
        res,
        result,
    );
}

/**
 * Retrieve retention review statistics.
 */

export async function getAdministratorRetentionStatisticsController(
    req,
    res,
) {
    const auth = getAuditControllerAuth(
        req,
        'admin',
    );

    getAuditValidatedInput(req, 'query');

    const result =
        await getAdministratorRetentionStatistics({
            auth,
        });

    return sendAuditResult(
        res,
        result,
    );
}
