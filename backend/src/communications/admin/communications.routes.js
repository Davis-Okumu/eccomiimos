import {
    createAdminExtendedCommunicationsReportingRouter,
} from './communications.extended-reporting.routes.js';

import { Router } from 'express';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    createAdminCommunicationsManagementRouter,
} from './communications.management.routes.js';

import {
    createAdminCommunicationsReportingRouter,
} from './communications.reporting.routes.js';

const COMMUNICATIONS_ADMIN_HTTP_ENABLED = false;

function assertDependencies(dependencies) {
    if (
        !dependencies ||
        typeof dependencies !== 'object' ||
        Array.isArray(dependencies)
    ) {
        throw new TypeError(
            'Trusted communications dependencies are required.',
        );
    }

    const allowed = new Set([
        'secret',
        'encryptionKey',
    ]);

    for (const key of Object.keys(dependencies)) {
        if (!allowed.has(key)) {
            throw new TypeError(
                'Unexpected communications dependency.',
            );
        }
    }

    for (const key of allowed) {
        if (
            !Object.hasOwn(dependencies, key) ||
            dependencies[key] === undefined ||
            dependencies[key] === null ||
            dependencies[key] === ''
        ) {
            throw new TypeError(
                'Required communications dependency missing.',
            );
        }
    }

    return Object.freeze({
        secret: dependencies.secret,
        encryptionKey: dependencies.encryptionKey,
    });
}

function requireAdministrator(req, res, next) {
    const auth = req.auth;

    if (!auth?.actorId || !auth?.sessionId) {
        return next(new AuthenticationError());
    }

    if (
        auth.actorType !== 'admin' ||
        auth.mustChangePassword !== false ||
        auth.mfaVerified !== true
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

function requireActivation(req, res, next) {
    if (COMMUNICATIONS_ADMIN_HTTP_ENABLED !== true) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'COMMUNICATIONS_ADMIN_UNAVAILABLE',
                message:
                    'Communications administration is unavailable.',
            },
        });
    }

    return next();
}

export const ADMIN_COMMUNICATIONS_ROUTE_MANIFEST =
    Object.freeze([
        Object.freeze({
            key: 'management',
            mountPath: '/management',
            administratorOnly: true,
            mutationsSupported: true,
        }),
        Object.freeze({
            key: 'reporting',
            mountPath: '/reporting',
            administratorOnly: true,
            mutationsSupported: false,
        }),
        Object.freeze({
            key: 'extended_reporting',
            mountPath: '/extended-reporting',
            administratorOnly: true,
            mutationsSupported: false,
        }),
    ]);

export function createAdminCommunicationsRouter(
    dependencies,
) {
    const trusted = assertDependencies(dependencies);

    const router = Router();

    router.use(preventCaching);
    router.use(requireAdministrator);
    router.use(requireActivation);
    router.use(requireCsrf);

    router.use(
        '/management',
        createAdminCommunicationsManagementRouter(trusted),
    );

    router.use(
        '/reporting',
        createAdminCommunicationsReportingRouter(),
    );

    router.use(
        '/extended-reporting',
        createAdminExtendedCommunicationsReportingRouter(),
    );

    return router;
}

export const ADMIN_COMMUNICATIONS_CAPABILITIES =
    Object.freeze({
        managementCompositionPrepared: true,
        reportingCompositionPrepared: true,
        templateMutationCompositionInherited: true,
        administratorOnly: true,
        completedMfaRequired: true,
        explicitChildPermissionsPreserved: true,
        csrfProtectionPrepared: true,
        trustedDependencyInjection: true,
        independentActivationLock: true,
        centralRegistrationComplete: true,
        extendedReportingConnected: true,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });

export default createAdminCommunicationsRouter;
