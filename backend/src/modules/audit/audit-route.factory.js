import { Router } from 'express';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requireAdministrator,
    requireClient,
} from '../../middleware/authentication.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    sensitiveOperationRateLimiter,
} from '../../middleware/rate-limit.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    requireFullyAuthenticated,
} from '../auth/session.service.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    AUDIT_ROUTE_ACTOR,
    AUDIT_ROUTE_ACCESS,
    AUDIT_ROUTE_BODY,
    assertAuditRouteActor,
    assertAuditRouteDefinition,
    getAuditRoutePermission,
} from './audit-route.policy.js';

/**
 * Accept an omitted request body only for the
 * explicitly configured customer cancellation route.
 *
 * Supplied bodies are never discarded or replaced.
 * Non-empty bodies must pass content-type checks
 * and the strict empty-object validation schema.
 */
export function normalizeAuditCancellationBody(
    req,
    res,
    next,
) {
    const contentLength = req.headers['content-length'];
    const transferEncoding = req.headers['transfer-encoding'];

    const hasFramedBody =
        transferEncoding !== undefined ||
        (
            contentLength !== undefined &&
            contentLength !== '0'
        );

    if (hasFramedBody) {
        return requireJson(req, res, next);
    }

    if (req.body === undefined) {
        req.body = {};
    }

    if (
        req.body === null ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body)
    ) {
        return next(new BadRequestError());
    }

    return next();
}

function createActorMiddleware(actorType) {
    assertAuditRouteActor(actorType);

    return actorType === AUDIT_ROUTE_ACTOR.ADMINISTRATOR
        ? requireAdministrator
        : requireClient;
}

function createBodyMiddleware(bodyMode) {
    switch (bodyMode) {
        case AUDIT_ROUTE_BODY.NONE:
            return [];

        case AUDIT_ROUTE_BODY.JSON:
            return [requireJson];

        case AUDIT_ROUTE_BODY.OPTIONAL_EMPTY_JSON:
            return [normalizeAuditCancellationBody];

        default:
            throw new TypeError(
                'Unsupported audit route body mode.',
            );
    }
}

export function createAuditRouteMiddleware(
    actorType,
    definition,
) {
    const route = assertAuditRouteDefinition(
        actorType,
        definition,
    );

    const permission = getAuditRoutePermission(
        actorType,
        route.access,
    );

    const middleware = [
        createActorMiddleware(actorType),

        requireFullyAuthenticated,

        requirePermission(
            permission.resource,
            permission.action,
            permission.accessScope,
        ),
    ];

    if (route.access === AUDIT_ROUTE_ACCESS.MUTATION) {
        middleware.push(
            requireCsrf,
            sensitiveOperationRateLimiter,
        );
    }

    middleware.push(
        ...createBodyMiddleware(route.bodyMode),
        validateRequest(route.validation),
        asyncHandler(route.controller),
    );

    return Object.freeze(middleware);
}

function getRouteShape(path) {
    return path
        .split('/')
        .map((segment) =>
            segment.startsWith(':')
                ? ':parameter'
                : segment,
        )
        .join('/');
}

function compareRouteSpecificity(left, right) {
    const leftSegments = left.path.split('/').slice(1);
    const rightSegments = right.path.split('/').slice(1);

    const length = Math.min(
        leftSegments.length,
        rightSegments.length,
    );

    for (let index = 0; index < length; index += 1) {
        const leftDynamic =
            leftSegments[index].startsWith(':');

        const rightDynamic =
            rightSegments[index].startsWith(':');

        if (leftDynamic !== rightDynamic) {
            return leftDynamic ? 1 : -1;
        }
    }

    return rightSegments.length - leftSegments.length;
}

export function createAuditRouter({
    actorType,
    routes,
} = {}) {
    assertAuditRouteActor(actorType);

    if (!Array.isArray(routes) || routes.length === 0) {
        throw new TypeError(
            'Audit route definitions are required.',
        );
    }

    const registered = new Set();

    const definitions = routes.map((definition) => {
        const route = assertAuditRouteDefinition(
            actorType,
            definition,
        );

        const key =
            `${route.method}:${getRouteShape(route.path)}`;

        if (registered.has(key)) {
            throw new TypeError(
                'Duplicate audit route registration.',
            );
        }

        registered.add(key);

        return route;
    });

    definitions.sort(compareRouteSpecificity);

    const router = Router({
        caseSensitive: true,
        strict: true,
    });

    for (const route of definitions) {
        router[route.method](
            route.path,
            ...createAuditRouteMiddleware(
                actorType,
                route,
            ),
        );
    }

    return router;
}
