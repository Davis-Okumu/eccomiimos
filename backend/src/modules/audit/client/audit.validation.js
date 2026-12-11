import {
    auditPublicIdParamsSchema,
    auditActionSchema,
    auditResourceTypeSchema,
    auditOutcomeSchema,
    auditEmptyQuerySchema,
    createAuditListQuerySchema,
} from '../audit.validation.js';

/**
 * Customer personal activity history.
 *
 * Customer identity is derived exclusively from
 * the authenticated server context.
 *
 * Strict query validation rejects unsupported
 * filters and account ownership overrides.
 */

export const customerAuditListQuerySchema =
    createAuditListQuerySchema({
        action: auditActionSchema.optional(),

        resourceType:
            auditResourceTypeSchema.optional(),

        outcome: auditOutcomeSchema.optional(),
    });

/**
 * Retrieve one customer-owned activity record.
 *
 * UUID validation does not establish ownership.
 * The service and repository enforce ownership.
 */

export const customerAuditDetailParamsSchema =
    auditPublicIdParamsSchema;

export const customerAuditDetailQuerySchema =
    auditEmptyQuerySchema;

/**
 * Request validation descriptors.
 */

export const customerAuditListValidation =
    Object.freeze({
        query: customerAuditListQuerySchema,
    });

export const customerAuditDetailValidation =
    Object.freeze({
        params: customerAuditDetailParamsSchema,
        query: customerAuditDetailQuerySchema,
    });
