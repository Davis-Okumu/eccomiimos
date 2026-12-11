import { Router } from 'express';

import {
    createCommunicationsReportingAdapters,
} from './communications.reporting.adapters.js';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    createCommunicationsReportingControllers,
} from './communications.reporting.controller.js';

import {
    reportingTemplateListValidation,
    reportingTemplateInspectionValidation,
    reportingMessageListValidation,
    reportingMessageInspectionValidation,
    reportingStatisticsValidation,
} from './communications.reporting.validation.js';

const REPORTING_HTTP_ENABLED = false;

function requireAdministrator(req, res, next) {
    if (
        !req.auth?.actorId ||
        !req.auth?.sessionId ||
        req.auth.actorType !== 'admin' ||
        req.auth.mustChangePassword !== false ||
        req.auth.mfaVerified !== true
    ) {
        return next(new AuthorizationError());
    }

    return next();
}

function preventCaching(req, res, next) {
    res.setHeader(
        'Cache-Control',
        'no-store, private, max-age=0',
    );

    res.setHeader('Referrer-Policy', 'no-referrer');

    return next();
}

function requireActivation(req, res, next) {
    if (REPORTING_HTTP_ENABLED !== true) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'COMMUNICATIONS_REPORTING_UNAVAILABLE',
                message:
                    'Communications reporting is unavailable.',
            },
        });
    }

    return next();
}

/**
 * Permission names remain subject to central registry
 * reconciliation before HTTP activation.
 */
export function createAdminCommunicationsReportingRouter() {
    const adapters =
        createCommunicationsReportingAdapters();
    const router = Router();

    const controllers =
        createCommunicationsReportingControllers(adapters);

    router.use(preventCaching);
    router.use(requireAdministrator);
    router.use(requireActivation);

    router.get(
        '/templates',
        requirePermission(
            'communication_templates',
            'read',
            'all',
        ),
        validateRequest(reportingTemplateListValidation),
        asyncHandler(controllers.listTemplates),
    );

    router.get(
        '/templates/:publicId',
        requirePermission(
            'communication_templates',
            'read',
            'all',
        ),
        validateRequest(reportingTemplateInspectionValidation),
        asyncHandler(controllers.inspectTemplate),
    );

    router.get(
        '/deliveries',
        requirePermission(
            'communication_messages',
            'read',
            'all',
        ),
        validateRequest(reportingMessageListValidation),
        asyncHandler(controllers.listMessages),
    );

    router.get(
        '/deliveries/:publicId',
        requirePermission(
            'communication_messages',
            'read',
            'all',
        ),
        validateRequest(reportingMessageInspectionValidation),
        asyncHandler(controllers.inspectMessage),
    );

    router.get(
        '/statistics',
        requirePermission(
            'communication_messages',
            'read',
            'all',
        ),
        validateRequest(reportingStatisticsValidation),
        asyncHandler(controllers.statistics),
    );

    return router;
}
