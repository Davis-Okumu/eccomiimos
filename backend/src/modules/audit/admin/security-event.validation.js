import {
    auditPublicIdParamsSchema,
    auditDatabaseIdSchema,
    auditSeveritySchema,
    auditRequestIdSchema,
    auditQueryBooleanSchema,
    auditStatisticsQuerySchema,
    auditMutationCredentialsSchema,
    auditEmptyQuerySchema,
    securityEventTypeSchema,
    createAuditListQuerySchema,
} from '../audit.validation.js';

/**
 * Administrator security event listing.
 *
 * Resolution status is parsed from explicit
 * true/false query strings.
 */

export const administratorSecurityEventListQuerySchema =
    createAuditListQuerySchema({
        eventType: securityEventTypeSchema.optional(),

        severity: auditSeveritySchema.optional(),

        administratorId:
            auditDatabaseIdSchema.optional(),

        clientId:
            auditDatabaseIdSchema.optional(),

        requestId: auditRequestIdSchema.optional(),

        resolved: auditQueryBooleanSchema.optional(),
    });

/**
 * Retrieve one security event.
 */

export const administratorSecurityEventDetailParamsSchema =
    auditPublicIdParamsSchema;

export const administratorSecurityEventDetailQuerySchema =
    auditEmptyQuerySchema;

/**
 * Bounded security event statistics.
 */

export const administratorSecurityEventStatisticsQuerySchema =
    auditStatisticsQuerySchema;

/**
 * Resolve an existing security event.
 *
 * The event identifier comes from route parameters.
 *
 * The body accepts only:
 * - reasonCode
 * - currentPassword
 * - code
 *
 * Resolution time, actor identity, request ID,
 * severity and event metadata are server-controlled.
 */

export const administratorSecurityEventResolveParamsSchema =
    auditPublicIdParamsSchema;

export const administratorSecurityEventResolveBodySchema =
    auditMutationCredentialsSchema;

/**
 * Request validation descriptors.
 */

export const administratorSecurityEventListValidation =
    Object.freeze({
        query: administratorSecurityEventListQuerySchema,
    });

export const administratorSecurityEventDetailValidation =
    Object.freeze({
        params: administratorSecurityEventDetailParamsSchema,
        query: administratorSecurityEventDetailQuerySchema,
    });

export const administratorSecurityEventStatisticsValidation =
    Object.freeze({
        query: administratorSecurityEventStatisticsQuerySchema,
    });

export const administratorSecurityEventResolveValidation =
    Object.freeze({
        params: administratorSecurityEventResolveParamsSchema,
        query: auditEmptyQuerySchema,
        body: administratorSecurityEventResolveBodySchema,
    });
