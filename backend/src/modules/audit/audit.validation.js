import { z } from 'zod';

import {
    config,
} from '../../config/env.js';

import {
    publicIdSchema,
    databaseIdSchema,
    paginationSchema,
} from '../../validators/common.validators.js';

import {
    AUDIT_ACTION,
    AUDIT_ACTOR_TYPE,
    AUDIT_SEVERITY,
    AUDIT_OUTCOME,
} from '../../constants/audit.constants.js';

import {
    AUDIT_POLICY,
} from './audit.policy.js';

import {
    SECURITY_EVENT_TYPE,
} from './security-event.policy.js';

import {
    PRIVACY_REQUEST_TYPE,
    PRIVACY_REQUEST_STATUS,
    PRIVACY_REQUEST_POLICY,
} from './privacy-request.policy.js';

import {
    RETENTION_RESOURCE,
    RETENTION_DISPOSAL_METHOD,
    RETENTION_POLICY,
} from './retention.policy.js';

/**
 * Shared HTTP validation primitives.
 *
 * These schemas validate request input only.
 * Authorization, ownership, state transitions,
 * transaction integrity and legal review remain
 * the responsibility of the service layer.
 */

export const AUDIT_VALIDATION_POLICY = Object.freeze({
    maximumPageSize: 100,
    maximumOffset: 1000000,
    maximumStatisticsDays: 90,
    maximumPrivacyStatisticsDays: 366,
    maximumResourceTypeLength: 100,
    maximumResourceIdLength: 100,
    maximumReasonCodeLength: 100,
    maximumCredentialBytes: 1024,
    rejectUnknownFields: true,
    allowClientActorOverride: false,
    allowClientOwnershipOverride: false,
    allowAutomaticDisposal: false,
});

export const auditPublicIdSchema = publicIdSchema;

export const auditDatabaseIdSchema = databaseIdSchema;

export const auditPublicIdParamsSchema = z.strictObject({
    publicId: auditPublicIdSchema,
});

export const auditActionSchema = z.enum(
    Object.values(AUDIT_ACTION),
);

export const auditActorTypeSchema = z.enum(
    Object.values(AUDIT_ACTOR_TYPE),
);

export const auditSeveritySchema = z.enum(
    Object.values(AUDIT_SEVERITY),
);

export const auditOutcomeSchema = z.enum(
    Object.values(AUDIT_OUTCOME),
);

export const securityEventTypeSchema = z.enum(
    Object.values(SECURITY_EVENT_TYPE),
);

export const privacyRequestTypeSchema = z.enum(
    Object.values(PRIVACY_REQUEST_TYPE),
);

export const privacyRequestStatusSchema = z.enum(
    Object.values(PRIVACY_REQUEST_STATUS),
);

export const retentionResourceSchema = z.enum(
    Object.values(RETENTION_RESOURCE),
);

export const retentionDisposalMethodSchema = z.enum(
    Object.values(RETENTION_DISPOSAL_METHOD),
);

export const retentionDaysSchema = z.number()
    .int()
    .min(RETENTION_POLICY.minimumRetentionDays)
    .max(RETENTION_POLICY.maximumRetentionDays);

export const retentionBatchSizeSchema = z.string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(
        z.number()
            .int()
            .min(1)
            .max(RETENTION_POLICY.maximumBatchSize),
    )
    .optional()
    .default(RETENTION_POLICY.defaultBatchSize);

/**
 * Query strings must use explicit true or false.
 *
 * Boolean coercion is deliberately avoided because
 * Boolean('false') evaluates to true.
 */

export const auditQueryBooleanSchema = z.enum([
    'true',
    'false',
]).transform(
    (value) => value === 'true',
);

export const auditBodyBooleanSchema = z.boolean();

export const auditConfirmationSchema = z.literal(true);

/**
 * Strict UTC timestamps.
 *
 * The repositories consume canonical ISO timestamps
 * with millisecond precision.
 */

export const auditUtcDateTimeSchema = z.string()
    .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
        'A UTC timestamp with millisecond precision is required.',
    )
    .refine(
        (value) => {
            const timestamp = new Date(value);

            return (
                Number.isFinite(timestamp.getTime()) &&
                timestamp.toISOString() === value &&
                Number(value.slice(0, 4)) >= 1000
            );
        },
        'Invalid UTC timestamp.',
    );

export const auditFutureDateTimeSchema =
    auditUtcDateTimeSchema.refine(
        (value) => Date.parse(value) > Date.now(),
        'The timestamp must be in the future.',
    );

export const auditResourceTypeSchema = z.string()
    .min(1)
    .max(
        AUDIT_VALIDATION_POLICY.maximumResourceTypeLength,
    )
    .regex(/^[a-z][a-z0-9_]*$/);

export const auditResourceIdSchema = z.string()
    .trim()
    .min(1)
    .max(
        AUDIT_VALIDATION_POLICY.maximumResourceIdLength,
    )
    .refine(
        (value) => !/[\u0000-\u001F\u007F]/.test(value),
        'Invalid resource identifier.',
    );

export const auditRequestIdSchema = z.uuid();

export const auditReasonCodeSchema = z.string()
    .min(1)
    .max(
        AUDIT_VALIDATION_POLICY.maximumReasonCodeLength,
    )
    .regex(/^[A-Z][A-Z0-9_]*$/);

/**
 * Existing passwords are not trimmed or normalized.
 *
 * Reauthentication verifies an existing credential,
 * rather than enforcing the new-password policy.
 */

export const auditCurrentPasswordSchema = z.string()
    .min(1)
    .max(
        AUDIT_VALIDATION_POLICY.maximumCredentialBytes,
    )
    .refine(
        (value) =>
            Buffer.byteLength(value, 'utf8') <=
            AUDIT_VALIDATION_POLICY.maximumCredentialBytes,
        'Invalid credential length.',
    );

export const auditMfaCodeSchema = z.string()
    .regex(/^\d{6}$/);

export const auditMutationCredentialsShape = Object.freeze({
    reasonCode: auditReasonCodeSchema,
    currentPassword: auditCurrentPasswordSchema,
    code: auditMfaCodeSchema,
});

export const auditMutationCredentialsSchema = z.strictObject(
    auditMutationCredentialsShape,
);

/**
 * Privacy descriptions are bounded and normalized.
 * No administrator-controlled fields are included.
 */

export const privacyDescriptionSchema = z.string()
    .max(PRIVACY_REQUEST_POLICY.maximumDescriptionLength)
    .refine(
        (value) =>
            !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(
                value,
            ),
        'Invalid description characters.',
    )
    .transform(
        (value) =>
            value.replace(/\r\n?/g, '\n').trim() || null,
    )
    .nullable()
    .optional();

/**
 * Shared pagination retains the established backend
 * query format and enforces the audit repository limits.
 */

export const auditPaginationShape = Object.freeze({
    ...paginationSchema.shape,

    limit: z.string()
        .regex(/^[1-9]\d{0,2}$/)
        .transform(Number)
        .pipe(
            z.number()
                .int()
                .min(1)
                .max(
                    Math.min(
                        config.business.maxPageSize,
                        AUDIT_VALIDATION_POLICY.maximumPageSize,
                    ),
                ),
        )
        .optional()
        .default(
            Math.min(
                config.business.defaultPageSize,
                AUDIT_VALIDATION_POLICY.maximumPageSize,
                config.business.maxPageSize,
            ),
        ),
});

export function validateAuditPagination(value, context) {
    const offset = (value.page - 1) * value.limit;

    if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > AUDIT_VALIDATION_POLICY.maximumOffset
    ) {
        context.addIssue({
            code: 'custom',
            path: ['page'],
            message: 'Pagination offset exceeds the permitted limit.',
        });
    }
}

export const auditPaginationSchema = z.strictObject(
    auditPaginationShape,
).superRefine(validateAuditPagination);

/**
 * Date filters are inclusive at the lower boundary
 * and exclusive at the upper boundary.
 */

export const auditDateFilterShape = Object.freeze({
    from: auditUtcDateTimeSchema.optional(),
    to: auditUtcDateTimeSchema.optional(),
});

export function validateAuditDateOrder(value, context) {
    if (
        value.from !== undefined &&
        value.to !== undefined &&
        Date.parse(value.from) >= Date.parse(value.to)
    ) {
        context.addIssue({
            code: 'custom',
            path: ['to'],
            message: 'The end timestamp must follow the start timestamp.',
        });
    }
}

export const auditDateFilterSchema = z.strictObject(
    auditDateFilterShape,
).superRefine(validateAuditDateOrder);

/**
 * Construct bounded statistics queries.
 *
 * Both boundaries are mandatory for statistics.
 */

export function createAuditStatisticsQuerySchema(
    maximumDays =
        AUDIT_VALIDATION_POLICY.maximumStatisticsDays,
) {
    if (
        !Number.isSafeInteger(maximumDays) ||
        maximumDays < 1 ||
        maximumDays >
            AUDIT_VALIDATION_POLICY.maximumPrivacyStatisticsDays
    ) {
        throw new RangeError('Invalid statistics range limit.');
    }

    return z.strictObject({
        from: auditUtcDateTimeSchema,
        to: auditUtcDateTimeSchema,
    }).superRefine((value, context) => {
        validateAuditDateOrder(value, context);

        const duration =
            Date.parse(value.to) -
            Date.parse(value.from);

        if (duration > maximumDays * 86400000) {
            context.addIssue({
                code: 'custom',
                path: ['to'],
                message: 'Statistics date range exceeds the permitted limit.',
            });
        }
    });
}

export const auditStatisticsQuerySchema =
    createAuditStatisticsQuerySchema();

export const privacyStatisticsQuerySchema =
    createAuditStatisticsQuerySchema(
        AUDIT_VALIDATION_POLICY.maximumPrivacyStatisticsDays,
    );

/**
 * Compose strict list-query schemas.
 *
 * Reserved pagination and date fields cannot be
 * overridden by interface-specific filters.
 */

export function createAuditListQuerySchema(
    filterShape = {},
) {
    if (
        filterShape === null ||
        typeof filterShape !== 'object' ||
        Array.isArray(filterShape)
    ) {
        throw new TypeError('Invalid audit filter schema.');
    }

    for (const key of Object.keys(filterShape)) {
        if (
            Object.hasOwn(auditPaginationShape, key) ||
            Object.hasOwn(auditDateFilterShape, key)
        ) {
            throw new TypeError(
                'Reserved audit query field cannot be overridden.',
            );
        }
    }

    return z.strictObject({
        ...auditPaginationShape,
        ...auditDateFilterShape,
        ...filterShape,
    }).superRefine((value, context) => {
        validateAuditPagination(value, context);
        validateAuditDateOrder(value, context);
    });
}

/**
 * Compose strict privileged mutation bodies.
 *
 * Authentication credentials cannot be replaced by
 * operation-specific fields.
 */

export function createAuditMutationBodySchema(
    operationShape = {},
) {
    if (
        operationShape === null ||
        typeof operationShape !== 'object' ||
        Array.isArray(operationShape)
    ) {
        throw new TypeError('Invalid audit mutation schema.');
    }

    for (const key of Object.keys(operationShape)) {
        if (
            Object.hasOwn(
                auditMutationCredentialsShape,
                key,
            )
        ) {
            throw new TypeError(
                'Reserved audit credential field cannot be overridden.',
            );
        }
    }

    return z.strictObject({
        ...auditMutationCredentialsShape,
        ...operationShape,
    });
}

export const retentionResourceParamsSchema = z.strictObject({
    resourceType: retentionResourceSchema,
});

export const auditEmptyQuerySchema = z.strictObject({});

export const auditEmptyBodySchema = z.strictObject({});

/**
 * Detect configuration drift when the module is
 * eventually loaded by the application.
 */

if (
    AUDIT_POLICY.maximumPageSize !== undefined &&
    AUDIT_POLICY.maximumPageSize <
        AUDIT_VALIDATION_POLICY.maximumPageSize
) {
    throw new Error(
        'Audit validation pagination exceeds the shared audit policy.',
    );
}
