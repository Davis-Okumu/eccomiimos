import {
    auditPublicIdParamsSchema,
    auditDatabaseIdSchema,
    auditActorTypeSchema,
    auditActionSchema,
    auditResourceTypeSchema,
    auditResourceIdSchema,
    auditOutcomeSchema,
    auditSeveritySchema,
    auditRequestIdSchema,
    auditStatisticsQuerySchema,
    auditEmptyQuerySchema,
    createAuditListQuerySchema,
} from '../audit.validation.js';

/**
 * Administrator audit history.
 *
 * All filters correspond to the existing
 * administrator audit query service.
 *
 * Authentication and permission enforcement
 * remain in the middleware and service layers.
 */

export const administratorAuditListQuerySchema =
    createAuditListQuerySchema({
        actorType: auditActorTypeSchema.optional(),

        administratorId:
            auditDatabaseIdSchema.optional(),

        clientId:
            auditDatabaseIdSchema.optional(),

        action: auditActionSchema.optional(),

        resourceType:
            auditResourceTypeSchema.optional(),

        resourceId:
            auditResourceIdSchema.optional(),

        outcome: auditOutcomeSchema.optional(),

        severity: auditSeveritySchema.optional(),

        requestId: auditRequestIdSchema.optional(),
    });

/**
 * Retrieve one administrator audit record.
 */

export const administratorAuditDetailParamsSchema =
    auditPublicIdParamsSchema;

export const administratorAuditDetailQuerySchema =
    auditEmptyQuerySchema;

/**
 * Bounded administrator audit statistics.
 *
 * Requires canonical UTC from/to timestamps.
 * Maximum reporting interval: 90 days.
 */

export const administratorAuditStatisticsQuerySchema =
    auditStatisticsQuerySchema;

/**
 * Request validation descriptors.
 *
 * Compatible with validateRequest(schemas).
 */

export const administratorAuditListValidation =
    Object.freeze({
        query: administratorAuditListQuerySchema,
    });

export const administratorAuditDetailValidation =
    Object.freeze({
        params: administratorAuditDetailParamsSchema,
        query: administratorAuditDetailQuerySchema,
    });

export const administratorAuditStatisticsValidation =
    Object.freeze({
        query: administratorAuditStatisticsQuerySchema,
    });
