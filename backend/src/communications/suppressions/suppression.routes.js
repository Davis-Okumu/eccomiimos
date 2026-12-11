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
    createSuppressionControllers,
} from './suppression.controller.js';

import {
    suppressionInspectionValidation,
    suppressionHistoryValidation,
    suppressionAssertionValidation,
    suppressionReleaseValidation,
} from './suppression.validation.js';

const SUPPRESSION_HTTP_ENABLED = false;

function preventCaching(req, res, next) {
    res.setHeader(
        'Cache-Control',
        'no-store, private, max-age=0',
    );

    res.setHeader('Referrer-Policy', 'no-referrer');

    return next();
}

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

function requireActivation(req, res, next) {
    if (SUPPRESSION_HTTP_ENABLED !== true) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'SUPPRESSION_MANAGEMENT_UNAVAILABLE',
                message: 'Suppression management is unavailable.',
            },
        });
    }

    return next();
}

/**
 * Must be mounted behind the administrator interface's
 * authenticated session and CSRF middleware.
 */
export function createAdminSuppressionRouter({ secret }) {
    const router = Router();

    const controllers = createSuppressionControllers({
        secret,
    });

    router.use(preventCaching);
    router.use(requireAdministrator);
    router.use(requireActivation);

    router.get(
        '/suppressions/:suppressionPublicId/history',
        requirePermission(
            'communication_suppressions',
            'read',
            'all',
        ),
        validateRequest(suppressionHistoryValidation),
        asyncHandler(controllers.history),
    );

    router.get(
        '/suppressions/:suppressionPublicId',
        requirePermission(
            'communication_suppressions',
            'read',
            'all',
        ),
        validateRequest(suppressionInspectionValidation),
        asyncHandler(controllers.inspect),
    );

    router.post(
        '/suppressions',
        requirePermission(
            'communication_suppressions',
            'create',
            'all',
        ),
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(suppressionAssertionValidation),
        asyncHandler(controllers.assertSuppression),
    );

    router.post(
        '/suppressions/:suppressionPublicId/release',
        requirePermission(
            'communication_suppressions',
            'release',
            'all',
        ),
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(suppressionReleaseValidation),
        asyncHandler(controllers.release),
    );

    return router;
}

export const SUPPRESSION_HTTP_CAPABILITIES =
    Object.freeze({
        inspection: true,
        history: true,
        assertion: true,
        administrativeRelease: true,
        administratorOnly: true,
        permissionChecks: true,
        freshCredentialsForMutations: true,
        transactionalServiceIntegration: true,
        centralRouterMounted: false,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });