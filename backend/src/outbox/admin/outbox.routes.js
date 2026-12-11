import { Router } from 'express';

import {
    requireFullyAuthenticated,
} from '../../modules/auth/session.service.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    AuthorizationError,
    BadRequestError,
} from '../../errors/index.js';

import {
    outboxListValidation,
    outboxDetailValidation,
    outboxEmptyValidation,
} from './outbox.validation.js';

import {
    listOutboxEventsController,
    getOutboxEventController,
    getOutboxSummaryController,
    getOutboxHealthController,
    getOutboxCapabilitiesController,
} from './outbox.controller.js';

function requireAdministrator(req, res, next) {
    if (req.auth?.actorType !== 'admin') {
        return next(new AuthorizationError());
    }

    return next();
}

function rejectRequestBody(req, res, next) {
    const contentLength = req.headers['content-length'];

    if (
        req.headers['transfer-encoding'] !== undefined ||
        (
            contentLength !== undefined &&
            contentLength !== '0'
        ) ||
        (
            req.body !== undefined &&
            req.body !== null &&
            (
                typeof req.body !== 'object' ||
                Array.isArray(req.body) ||
                Object.keys(req.body).length !== 0
            )
        )
    ) {
        return next(new BadRequestError());
    }

    return next();
}

export function createAdministratorOutboxRouter() {
    const router = Router();

    router.use(
        requireFullyAuthenticated,
        requireAdministrator,
        requirePermission('outbox', 'read', 'all'),
        rejectRequestBody,
    );

    router.get(
        '/events',
        validateRequest(outboxListValidation),
        listOutboxEventsController,
    );

    router.get(
        '/events/:publicId',
        validateRequest(outboxDetailValidation),
        getOutboxEventController,
    );

    router.get(
        '/summary',
        validateRequest(outboxEmptyValidation),
        getOutboxSummaryController,
    );

    router.get(
        '/health',
        validateRequest(outboxEmptyValidation),
        getOutboxHealthController,
    );

    router.get(
        '/capabilities',
        validateRequest(outboxEmptyValidation),
        getOutboxCapabilitiesController,
    );

    return router;
}

export default createAdministratorOutboxRouter;