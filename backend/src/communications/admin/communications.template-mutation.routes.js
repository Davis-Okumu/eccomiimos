import { Router } from 'express';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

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
    inspectTemplateMutationReadiness,
} from './communications.template-mutation.readiness.js';

import {
    TEMPLATE_MUTATION_ACTIVATION,
} from './communications.template-mutation.policy.js';

import {
    templateMutationReadinessController,
    createTemplateController,
    updateTemplateController,
    activateTemplateController,
    deactivateTemplateController,
} from './communications.template-mutation.controller.js';

const RESOURCE = 'communication_templates';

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

    res.setHeader(
        'Referrer-Policy',
        'no-referrer',
    );

    return next();
}

function requireMutationActivation(req, res, next) {
    const readiness = inspectTemplateMutationReadiness();

    if (
        TEMPLATE_MUTATION_ACTIVATION.serviceEnabled !== true ||
        TEMPLATE_MUTATION_ACTIVATION.httpEnabled !== true ||
        readiness.httpReady !== true
    ) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'TEMPLATE_MUTATION_UNAVAILABLE',
                message: 'Template mutation is unavailable.',
            },
        });
    }

    return next();
}

export function createAdminTemplateMutationRouter() {
    const router = Router();

    router.use(preventCaching);
    router.use(requireAdministrator);

    router.get(
        '/readiness',
        requirePermission(RESOURCE, 'read', 'all'),
        asyncHandler(templateMutationReadinessController),
    );

    router.post(
        '/',
        requirePermission(RESOURCE, 'create', 'all'),
        requireMutationActivation,
        sensitiveOperationRateLimiter,
        requireCsrf,
        requireJson,
        asyncHandler(createTemplateController),
    );

    router.patch(
        '/:publicId/content',
        requirePermission(RESOURCE, 'update', 'all'),
        requireMutationActivation,
        sensitiveOperationRateLimiter,
        requireCsrf,
        requireJson,
        asyncHandler(updateTemplateController),
    );

    router.post(
        '/:publicId/activate',
        requirePermission(RESOURCE, 'activate', 'all'),
        requireMutationActivation,
        sensitiveOperationRateLimiter,
        requireCsrf,
        requireJson,
        asyncHandler(activateTemplateController),
    );

    router.post(
        '/:publicId/deactivate',
        requirePermission(RESOURCE, 'deactivate', 'all'),
        requireMutationActivation,
        sensitiveOperationRateLimiter,
        requireCsrf,
        requireJson,
        asyncHandler(deactivateTemplateController),
    );

    return router;
}

export const TEMPLATE_MUTATION_HTTP_CAPABILITIES =
    Object.freeze({
        administratorOnly: true,
        completedMfaRequired: true,
        passwordChangeCompletionRequired: true,
        explicitOperationPermissions: true,
        readinessEndpointPrepared: true,
        mutationEndpointsPrepared: true,
        mutationRateLimitingPrepared: true,
        csrfMiddlewarePrepared: true,
        jsonContentTypeRequired: true,
        cachePreventionPrepared: true,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });
