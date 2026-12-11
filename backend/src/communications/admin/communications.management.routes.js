import {
    createAdminTemplateMutationRouter,
} from './communications.template-mutation.routes.js';

import { Router } from 'express';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    sensitiveOperationRateLimiter,
} from '../../middleware/rate-limit.middleware.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    createCommunicationsManagementControllers,
} from './communications.management.controller.js';

import {
    newsletterListValidation,
    newsletterInspectionValidation,
    newsletterStatisticsValidation,
    campaignListValidation,
    campaignCreateValidation,
    campaignEditValidation,
    campaignScheduleValidation,
    campaignCancelValidation,
    campaignStatisticsValidation,
} from './communications.management.validation.js';

// Do not activate until central authentication, CSRF,
// configuration and response contracts are reconciled.
const MANAGEMENT_HTTP_ENABLED = false;

function requireAdministrator(req, res, next) {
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
    if (MANAGEMENT_HTTP_ENABLED !== true) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'COMMUNICATIONS_MANAGEMENT_UNAVAILABLE',
                message:
                    'Communications management is unavailable.',
            },
        });
    }

    return next();
}

/**
 * Administrator-only communications management.
 *
 * Mount after authenticated session and CSRF middleware.
 * Provider dispatch and consent overrides are not exposed.
 */
export function createAdminCommunicationsManagementRouter({
    secret,
    encryptionKey,
}) {
    const router = Router();

    const controllers =
        createCommunicationsManagementControllers({
            secret,
            encryptionKey,
        });

    router.use(preventCaching);
    router.use(requireAdministrator);
    router.use(requireActivation);

    router.use(
        '/templates',
        createAdminTemplateMutationRouter(),
    );

    router.get(
        '/newsletter/subscribers',
        requirePermission('newsletter', 'read', 'all'),
        validateRequest(newsletterListValidation),
        asyncHandler(controllers.listSubscribers),
    );

    router.get(
        '/newsletter/statistics',
        requirePermission('newsletter', 'read', 'all'),
        validateRequest(newsletterStatisticsValidation),
        asyncHandler(controllers.newsletterStatistics),
    );

    router.get(
        '/newsletter/subscribers/:publicId',
        requirePermission('newsletter', 'read', 'all'),
        validateRequest(newsletterInspectionValidation),
        asyncHandler(controllers.inspectSubscriber),
    );

    router.get(
        '/campaigns',
        requirePermission('campaigns', 'read', 'all'),
        validateRequest(campaignListValidation),
        asyncHandler(controllers.listCampaigns),
    );

    router.post(
        '/campaigns',
        requirePermission('campaigns', 'create', 'all'),
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(campaignCreateValidation),
        asyncHandler(controllers.createCampaign),
    );

    router.patch(
        '/campaigns/:publicId',
        requirePermission('campaigns', 'update', 'all'),
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(campaignEditValidation),
        asyncHandler(controllers.editCampaign),
    );

    router.post(
        '/campaigns/:publicId/schedule',
        requirePermission('campaigns', 'schedule', 'all'),
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(campaignScheduleValidation),
        asyncHandler(controllers.scheduleCampaign),
    );

    router.post(
        '/campaigns/:publicId/cancel',
        requirePermission('campaigns', 'cancel', 'all'),
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(campaignCancelValidation),
        asyncHandler(controllers.cancelCampaign),
    );

    router.get(
        '/campaigns/:publicId/statistics',
        requirePermission('campaigns', 'read', 'all'),
        validateRequest(campaignStatisticsValidation),
        asyncHandler(controllers.campaignStatistics),
    );

    return router;
}

export const COMMUNICATIONS_MANAGEMENT_HTTP_CAPABILITIES =
    Object.freeze({
        administratorInterfacePrepared: true,
        newsletterListingPrepared: true,
        newsletterInspectionPrepared: true,
        newsletterStatisticsPrepared: true,
        campaignListingPrepared: true,
        campaignDraftCreationPrepared: true,
        campaignDraftEditingPrepared: true,
        campaignSchedulingPrepared: true,
        campaignCancellationPrepared: true,
        campaignStatisticsPrepared: true,
        permissionMiddlewarePrepared: true,
        trustedAuditContextPrepared: true,
        clientManagementAccess: false,
        administratorConsentOverride: false,
        suppressionBypass: false,
        providerDispatchEnabled: false,
        deliveryAuthorized: false,
        templateMutationRouterRegistered: true,
        centralRegistration: true,
        runtimeVerified: false,
        activationReady: false,
    });
