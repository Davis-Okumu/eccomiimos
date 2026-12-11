import { z } from 'zod';

import {
    retentionResourceSchema,
    retentionResourceParamsSchema,
    retentionDisposalMethodSchema,
    retentionDaysSchema,
    retentionBatchSizeSchema,
    auditBodyBooleanSchema,
    auditEmptyQuerySchema,
    createAuditMutationBodySchema,
} from '../audit.validation.js';

/**
 * Administrator retention validation.
 *
 * Retention policies govern candidate review.
 * They do not authorize physical data disposal.
 */

/**
 * List configured retention policies.
 */

export const administratorRetentionListQuerySchema =
    auditEmptyQuerySchema;

/**
 * Retrieve a policy by its allowlisted resource type.
 */

export const administratorRetentionDetailParamsSchema =
    retentionResourceParamsSchema;

export const administratorRetentionDetailQuerySchema =
    auditEmptyQuerySchema;

/**
 * Create an inactive retention policy.
 *
 * Activation is intentionally excluded from
 * the creation request.
 */

export const administratorRetentionCreateBodySchema =
    createAuditMutationBodySchema({
        resourceType:
            retentionResourceSchema,

        retentionDays:
            retentionDaysSchema,

        disposalMethod:
            retentionDisposalMethodSchema
                .default('manual_review'),
    });

/**
 * Replace the configuration of an inactive policy.
 *
 * Resource identity comes from the route parameters.
 * Active policies must be deactivated separately.
 */

export const administratorRetentionUpdateParamsSchema =
    retentionResourceParamsSchema;

export const administratorRetentionUpdateBodySchema =
    createAuditMutationBodySchema({
        retentionDays:
            retentionDaysSchema,

        disposalMethod:
            retentionDisposalMethodSchema,
    });

/**
 * Activate or deactivate candidate review.
 *
 * Activation requires three explicit confirmations.
 * These are administrative attestations and do not
 * constitute authorization to dispose of records.
 */

export const administratorRetentionStatusParamsSchema =
    retentionResourceParamsSchema;

export const administratorRetentionStatusBodySchema =
    createAuditMutationBodySchema({
        isActive:
            auditBodyBooleanSchema,

        legalReviewConfirmed:
            auditBodyBooleanSchema.optional(),

        legalHoldReviewConfirmed:
            auditBodyBooleanSchema.optional(),

        activationApproved:
            auditBodyBooleanSchema.optional(),
    }).superRefine((value, context) => {
        if (value.isActive !== true) {
            return;
        }

        for (const field of [
            'legalReviewConfirmed',
            'legalHoldReviewConfirmed',
            'activationApproved',
        ]) {
            if (value[field] !== true) {
                context.addIssue({
                    code: 'custom',
                    path: [field],
                    message:
                        'Explicit confirmation is required for activation.',
                });
            }
        }
    });

/**
 * Review a bounded batch of retention candidates.
 *
 * Arbitrary offsets, cutoff overrides, table names
 * and disposal instructions are not accepted.
 */

export const administratorRetentionCandidatesParamsSchema =
    retentionResourceParamsSchema;

export const administratorRetentionCandidatesQuerySchema =
    z.strictObject({
        batchSize:
            retentionBatchSizeSchema,
    });

/**
 * Count eligible age-based review candidates.
 */

export const administratorRetentionCandidateCountParamsSchema =
    retentionResourceParamsSchema;

export const administratorRetentionCandidateCountQuerySchema =
    auditEmptyQuerySchema;

/**
 * Aggregate retention review statistics.
 */

export const administratorRetentionStatisticsQuerySchema =
    auditEmptyQuerySchema;

/**
 * Middleware-compatible request descriptors.
 */

export const administratorRetentionListValidation =
    Object.freeze({
        query: administratorRetentionListQuerySchema,
    });

export const administratorRetentionDetailValidation =
    Object.freeze({
        params: administratorRetentionDetailParamsSchema,
        query: administratorRetentionDetailQuerySchema,
    });

export const administratorRetentionCreateValidation =
    Object.freeze({
        query: auditEmptyQuerySchema,
        body: administratorRetentionCreateBodySchema,
    });

export const administratorRetentionUpdateValidation =
    Object.freeze({
        params: administratorRetentionUpdateParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorRetentionUpdateBodySchema,
    });

export const administratorRetentionStatusValidation =
    Object.freeze({
        params: administratorRetentionStatusParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorRetentionStatusBodySchema,
    });

export const administratorRetentionCandidatesValidation =
    Object.freeze({
        params: administratorRetentionCandidatesParamsSchema,
        query: administratorRetentionCandidatesQuerySchema,
    });

export const administratorRetentionCandidateCountValidation =
    Object.freeze({
        params: administratorRetentionCandidateCountParamsSchema,
        query: administratorRetentionCandidateCountQuerySchema,
    });

export const administratorRetentionStatisticsValidation =
    Object.freeze({
        query: administratorRetentionStatisticsQuerySchema,
    });
