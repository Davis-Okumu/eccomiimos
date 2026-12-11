import { z } from 'zod';

import {
    auditPublicIdParamsSchema,
    auditEmptyQuerySchema,
    auditEmptyBodySchema,
    privacyRequestTypeSchema,
    privacyRequestStatusSchema,
    privacyDescriptionSchema,
    createAuditListQuerySchema,
} from '../audit.validation.js';

/**
 * Customer privacy request listing.
 *
 * Customer ownership is determined exclusively
 * from the authenticated server context.
 */

export const customerPrivacyListQuerySchema =
    createAuditListQuerySchema({
        requestType:
            privacyRequestTypeSchema.optional(),

        status:
            privacyRequestStatusSchema.optional(),
    });

/**
 * Customer privacy request details.
 */

export const customerPrivacyDetailParamsSchema =
    auditPublicIdParamsSchema;

export const customerPrivacyDetailQuerySchema =
    auditEmptyQuerySchema;

/**
 * Submit a privacy request.
 *
 * The customer cannot control:
 * - account ownership
 * - administrator assignment
 * - request status
 * - verification status
 * - processing deadlines
 * - completion timestamps
 */

export const customerPrivacySubmitBodySchema =
    z.strictObject({
        requestType:
            privacyRequestTypeSchema,

        description:
            privacyDescriptionSchema,
    });

/**
 * Cancel a customer-owned privacy request.
 *
 * Cancellation eligibility is determined by
 * the service and current persisted status.
 *
 * No additional body fields are accepted.
 */

export const customerPrivacyCancelParamsSchema =
    auditPublicIdParamsSchema;

export const customerPrivacyCancelBodySchema =
    auditEmptyBodySchema;

/**
 * Middleware-compatible request descriptors.
 */

export const customerPrivacyListValidation =
    Object.freeze({
        query: customerPrivacyListQuerySchema,
    });

export const customerPrivacyDetailValidation =
    Object.freeze({
        params: customerPrivacyDetailParamsSchema,
        query: customerPrivacyDetailQuerySchema,
    });

export const customerPrivacySubmitValidation =
    Object.freeze({
        query: auditEmptyQuerySchema,
        body: customerPrivacySubmitBodySchema,
    });

export const customerPrivacyCancelValidation =
    Object.freeze({
        params: customerPrivacyCancelParamsSchema,
        query: auditEmptyQuerySchema,
        body: customerPrivacyCancelBodySchema,
    });
