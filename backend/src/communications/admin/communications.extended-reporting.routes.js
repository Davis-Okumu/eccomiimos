import { Router } from 'express';
import { z } from 'zod';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    createRequestAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

import {
    createExtendedCommunicationsReportingService,
} from './communications.extended-reporting.service.js';

const EXTENDED_REPORTING_HTTP_ENABLED = false;

const publicId = z.string().regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
).refine(
    value => value !== '00000000-0000-0000-0000-000000000000',
);

const paramsSchema = z.object({
    publicId,
}).strict();

const emptyQuery = z.object({}).strict();

const paginationQuery = z.object({
    limit: z.string()
        .regex(/^[1-9][0-9]{0,2}$/)
        .transform(Number)
        .refine(value => value <= 100)
        .optional()
        .default('25'),

    beforePublicId: publicId.optional(),
}).strict();

function pageInput(query) {
    return {
        limit: query.limit,
        beforePublicId: query.beforePublicId ?? null,
    };
}

export function createAdminExtendedCommunicationsReportingRouter() {
    const router = Router();

    const service =
        createExtendedCommunicationsReportingService();

    router.use((req, res, next) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');

        if (!req.auth?.actorId || !req.auth?.sessionId) {
            return next(new AuthenticationError());
        }

        if (
            req.auth.actorType !== 'admin' ||
            req.auth.mustChangePassword !== false ||
            req.auth.mfaVerified !== true
        ) {
            return next(new AuthorizationError());
        }

        if (EXTENDED_REPORTING_HTTP_ENABLED !== true) {
            return res.status(503).json({
                success: false,
                error: {
                    code: 'COMMUNICATIONS_REPORTING_UNAVAILABLE',
                    message: 'Reporting is currently unavailable.',
                },
            });
        }

        return next();
    });

    router.get(
        '/templates/:publicId/content',
        requirePermission('communication_templates', 'read', 'all'),
        validateRequest({
            params: paramsSchema,
            query: emptyQuery,
        }),
        asyncHandler(async (req, res) => {
            const result = await service.inspectTemplate(
                req.validated.params.publicId,
                req.auth,
                createRequestAuditContext(req),
            );

            return sendSuccess(res, result);
        }),
    );

    router.get(
        '/deliveries/:publicId/attempts',
        requirePermission('communication_messages', 'read', 'all'),
        validateRequest({
            params: paramsSchema,
            query: paginationQuery,
        }),
        asyncHandler(async (req, res) => {
            const result = await service.listMessageAttempts(
                {
                    publicId: req.validated.params.publicId,
                    ...pageInput(req.validated.query),
                },
                req.auth,
                createRequestAuditContext(req),
            );

            return sendSuccess(res, result);
        }),
    );

    router.get(
        '/newsletter/outbox',
        requirePermission('communication_messages', 'read', 'all'),
        validateRequest({
            query: paginationQuery,
        }),
        asyncHandler(async (req, res) => {
            const result = await service.listOutbox(
                pageInput(req.validated.query),
                req.auth,
                createRequestAuditContext(req),
            );

            return sendSuccess(res, result);
        }),
    );

    router.get(
        '/newsletter/outbox/:publicId',
        requirePermission('communication_messages', 'read', 'all'),
        validateRequest({
            params: paramsSchema,
            query: emptyQuery,
        }),
        asyncHandler(async (req, res) => {
            const result = await service.inspectOutbox(
                req.validated.params.publicId,
                req.auth,
                createRequestAuditContext(req),
            );

            return sendSuccess(res, result);
        }),
    );

    router.get(
        '/newsletter/outbox/:publicId/attempts',
        requirePermission('communication_messages', 'read', 'all'),
        validateRequest({
            params: paramsSchema,
            query: paginationQuery,
        }),
        asyncHandler(async (req, res) => {
            const result = await service.listNewsletterAttempts(
                {
                    publicId: req.validated.params.publicId,
                    ...pageInput(req.validated.query),
                },
                req.auth,
                createRequestAuditContext(req),
            );

            return sendSuccess(res, result);
        }),
    );

    return router;
}
