import {
    auditPublicIdParamsSchema,
    auditDatabaseIdSchema,
    auditQueryBooleanSchema,
    auditBodyBooleanSchema,
    auditConfirmationSchema,
    auditFutureDateTimeSchema,
    auditEmptyQuerySchema,
    privacyRequestTypeSchema,
    privacyRequestStatusSchema,
    privacyStatisticsQuerySchema,
    createAuditListQuerySchema,
    createAuditMutationBodySchema,
} from '../audit.validation.js';

import {
    PRIVACY_REQUEST_STATUS,
} from '../privacy-request.policy.js';

/**
 * Administrator privacy request listing.
 *
 * Pagination and date boundaries are inherited
 * from the shared audit validation layer.
 */

export const administratorPrivacyListQuerySchema =
    createAuditListQuerySchema({
        requestType:
            privacyRequestTypeSchema.optional(),

        status:
            privacyRequestStatusSchema.optional(),

        clientId:
            auditDatabaseIdSchema.optional(),

        assignedAdminId:
            auditDatabaseIdSchema.optional(),

        unassigned:
            auditQueryBooleanSchema.optional(),

        overdue:
            auditQueryBooleanSchema.optional(),
    }).superRefine((value, context) => {
        if (
            value.unassigned === true &&
            value.assignedAdminId !== undefined
        ) {
            context.addIssue({
                code: 'custom',
                path: ['assignedAdminId'],
                message:
                    'An assignee cannot be specified for unassigned requests.',
            });
        }
    });

/**
 * Privacy request details.
 */

export const administratorPrivacyDetailParamsSchema =
    auditPublicIdParamsSchema;

export const administratorPrivacyDetailQuerySchema =
    auditEmptyQuerySchema;

/**
 * Assign or reassign a request.
 *
 * The service verifies administrator eligibility.
 */

export const administratorPrivacyAssignParamsSchema =
    auditPublicIdParamsSchema;

export const administratorPrivacyAssignBodySchema =
    createAuditMutationBodySchema({
        administratorId:
            auditDatabaseIdSchema,
    });

/**
 * Update a request deadline.
 *
 * The deadline must be a valid future UTC timestamp.
 * The service rechecks it inside the transaction.
 */

export const administratorPrivacyDeadlineParamsSchema =
    auditPublicIdParamsSchema;

export const administratorPrivacyDeadlineBodySchema =
    createAuditMutationBodySchema({
        dueAt: auditFutureDateTimeSchema,
    });

/**
 * Confirm that identity verification was performed.
 *
 * This confirmation is an administrator attestation.
 * It does not independently verify identity evidence.
 */

export const administratorPrivacyVerifyParamsSchema =
    auditPublicIdParamsSchema;

export const administratorPrivacyVerifyBodySchema =
    createAuditMutationBodySchema({
        identityVerificationConfirmed:
            auditConfirmationSchema,
    });

/**
 * Generic privacy status transitions.
 *
 * VERIFIED is deliberately excluded because
 * verification has a dedicated operation.
 *
 * PENDING is an initial state and cannot be
 * selected as a subsequent transition.
 */

export const administratorPrivacyTransitionStatusSchema =
    privacyRequestStatusSchema.refine(
        (value) =>
            value !== PRIVACY_REQUEST_STATUS.VERIFIED &&
            value !== PRIVACY_REQUEST_STATUS.PENDING,
        'This status cannot be selected through the transition operation.',
    );

export const administratorPrivacyTransitionParamsSchema =
    auditPublicIdParamsSchema;

export const administratorPrivacyTransitionBodySchema =
    createAuditMutationBodySchema({
        nextStatus:
            administratorPrivacyTransitionStatusSchema,

        manualReviewConfirmed:
            auditBodyBooleanSchema.optional(),

        legalRetentionReviewConfirmed:
            auditBodyBooleanSchema.optional(),
    }).superRefine((value, context) => {
        if (
            value.nextStatus ===
                PRIVACY_REQUEST_STATUS.COMPLETED &&
            value.manualReviewConfirmed !== true
        ) {
            context.addIssue({
                code: 'custom',
                path: ['manualReviewConfirmed'],
                message:
                    'Manual review confirmation is required for completion.',
            });
        }

        if (
            value.nextStatus !==
                PRIVACY_REQUEST_STATUS.COMPLETED &&
            (
                value.manualReviewConfirmed !== undefined ||
                value.legalRetentionReviewConfirmed !== undefined
            )
        ) {
            context.addIssue({
                code: 'custom',
                path: ['nextStatus'],
                message:
                    'Completion confirmations are only accepted for completion.',
            });
        }
    });

/**
 * Privacy request statistics.
 *
 * Maximum date range is inherited from the
 * shared privacy statistics validation policy.
 */

export const administratorPrivacyStatisticsQuerySchema =
    privacyStatisticsQuerySchema;

/**
 * Middleware-compatible request descriptors.
 */

export const administratorPrivacyListValidation =
    Object.freeze({
        query: administratorPrivacyListQuerySchema,
    });

export const administratorPrivacyDetailValidation =
    Object.freeze({
        params: administratorPrivacyDetailParamsSchema,
        query: administratorPrivacyDetailQuerySchema,
    });

export const administratorPrivacyAssignValidation =
    Object.freeze({
        params: administratorPrivacyAssignParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorPrivacyAssignBodySchema,
    });

export const administratorPrivacyDeadlineValidation =
    Object.freeze({
        params: administratorPrivacyDeadlineParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorPrivacyDeadlineBodySchema,
    });

export const administratorPrivacyVerifyValidation =
    Object.freeze({
        params: administratorPrivacyVerifyParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorPrivacyVerifyBodySchema,
    });

export const administratorPrivacyTransitionValidation =
    Object.freeze({
        params: administratorPrivacyTransitionParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorPrivacyTransitionBodySchema,
    });

export const administratorPrivacyStatisticsValidation =
    Object.freeze({
        query: administratorPrivacyStatisticsQuerySchema,
    });
