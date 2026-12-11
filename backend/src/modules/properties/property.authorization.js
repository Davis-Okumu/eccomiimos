import {
    createRequestAuditContext,
} from '../audit/audit.context.js';

import {
    assertRegisteredPropertyPermission,
} from './property.permissions.js';

import {
    AuthenticationError,
    AuthorizationError,
} from '../../errors/index.js';

import {
    requireAuthentication,
} from '../../middleware/authentication.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

/*
 * Server-side authorization boundary.
 *
 * Contexts must originate from authenticated requests.
 * Request bodies, parameters and headers must never
 * supply service authorization contexts.
 */
export function createPropertyAuthorizationBoundary() {
    const issuedContexts = new WeakMap();

    function normalizeActorId(value) {
        const valid =
            (
                typeof value === 'string' &&
                /^[1-9][0-9]{0,19}$/.test(value)
            ) ||
            (
                Number.isSafeInteger(value) &&
                value > 0
            );

        if (
            !valid ||
            BigInt(value) > 18446744073709551615n
        ) {
            throw new AuthenticationError();
        }

        return String(value);
    }

    function assertAuthenticatedRequest(req, actorType) {
        const auth = req?.auth;

        if (!auth?.actorId || !auth?.sessionId) {
            throw new AuthenticationError();
        }

        if (auth.actorType !== actorType) {
            throw new AuthorizationError();
        }

        if (auth.mustChangePassword !== false) {
            throw new AuthorizationError();
        }

        if (
            actorType === 'admin' &&
            auth.mfaVerified !== true
        ) {
            throw new AuthorizationError();
        }

        return auth;
    }

    function issueContext(req, actorType) {
        const auth = assertAuthenticatedRequest(
            req,
            actorType,
        );

        const context = Object.freeze(
            Object.create(null),
        );

        issuedContexts.set(context, {
            req,
            actorType,
            actorId: normalizeActorId(auth.actorId),
            sessionId: String(auth.sessionId),
        });

        return context;
    }

    function resolveContext(context, actorType) {
        if (!context || typeof context !== 'object') {
            throw new AuthenticationError();
        }

        const issued = issuedContexts.get(context);

        if (!issued || issued.actorType !== actorType) {
            throw new AuthorizationError();
        }

        const auth = assertAuthenticatedRequest(
            issued.req,
            actorType,
        );

        if (
            normalizeActorId(auth.actorId) !== issued.actorId ||
            String(auth.sessionId) !== issued.sessionId
        ) {
            throw new AuthenticationError();
        }

        return issued;
    }

    /*
     * Internal administrator identity bridge.
     *
     * Only contexts issued by this boundary are accepted.
     * This function must never be exposed as an HTTP handler.
     */
    function resolveAdministratorAuthentication(context) {
        const issued = resolveContext(context, 'admin');

        const auth = assertAuthenticatedRequest(
            issued.req,
            'admin',
        );

        if (
            normalizeActorId(auth.actorId) !== issued.actorId ||
            String(auth.sessionId) !== issued.sessionId
        ) {
            throw new AuthenticationError();
        }

        // Return an explicit allowlist rather than the request,
        // its headers, body or complete authentication object.
        return Object.freeze({
            actorType: 'admin',
            actorId: issued.actorId,
            actorPublicId: auth.actorPublicId,
            sessionId: issued.sessionId,
            sessionPublicId: auth.sessionPublicId,
            csrfTokenHash: auth.csrfTokenHash,
            mfaVerified: auth.mfaVerified === true,
            mustChangePassword: auth.mustChangePassword,
        });
    }

    function executePermissionMiddleware(
        req,
        resource,
        action,
        accessScope,
    ) {
        return new Promise((resolve, reject) => {
            const middleware = requirePermission(
                resource,
                action,
                accessScope,
            );

            middleware(req, undefined, (error) => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve();
            });
        });
    }

    async function authorizeAdministrator(
        context,
        permission,
        { requiredScope = 'all' } = {},
    ) {
        const issued = resolveContext(context, 'admin');

        if (
            typeof permission !== 'string' ||
            !/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_]*$/.test(
                permission,
            ) ||
            requiredScope !== 'all'
        ) {
            throw new AuthorizationError();
        }

        assertRegisteredPropertyPermission(permission);

        const [resource, action] = permission.split('.');

        await executePermissionMiddleware(
            issued.req,
            resource,
            action,
            requiredScope,
        );

        return Object.freeze({
            administratorId: issued.actorId,
            auditContext: createRequestAuditContext(
                issued.req,
            ),
        });
    }

    async function authorizeClient(context) {
        const issued = resolveContext(context, 'client');

        return Object.freeze({
            clientId: issued.actorId,
        });
    }

    function fullAuthentication(actorType) {
        return function requireFullAuthentication(
            req,
            res,
            next,
        ) {
            try {
                assertAuthenticatedRequest(req, actorType);
                return next();
            } catch (error) {
                return next(error);
            }
        };
    }

    function createSecurity(actorType, requireCsrf) {
        if (typeof requireCsrf !== 'function') {
            throw new TypeError(
                'Trusted CSRF middleware is required.',
            );
        }

        return Object.freeze({
            authenticate: requireAuthentication(actorType),
            requireFullAuthentication:
                fullAuthentication(actorType),
            requireCsrf,
        });
    }

    return Object.freeze({
        authorizeAdministrator,
        authorizeClient,
        resolveAdministratorAuthentication,

        getAdministratorContext(req) {
            return issueContext(req, 'admin');
        },

        getClientContext(req) {
            return issueContext(req, 'client');
        },

        createAdministratorSecurity(requireCsrf) {
            return createSecurity('admin', requireCsrf);
        },

        createClientSecurity(requireCsrf) {
            return createSecurity('client', requireCsrf);
        },
    });
}
