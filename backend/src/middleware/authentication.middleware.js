import {
    AuthenticationError,
    AuthorizationError,
} from '../errors/index.js';

export function requireAuthentication(actorType) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid authentication interface.');
    }

    return function authenticationMiddleware(req, res, next) {
        const auth = req.auth;

        if (!auth?.actorId || !auth?.sessionId) {
            return next(new AuthenticationError());
        }

        if (auth.actorType !== actorType) {
            return next(new AuthorizationError());
        }

        return next();
    };
}

export const requireAdministrator =
    requireAuthentication('admin');

export const requireClient =
    requireAuthentication('client');

export function requireCompletedMfa(req, res, next) {
    if (!req.auth?.sessionId) {
        return next(new AuthenticationError());
    }

    if (req.auth.mfaVerified !== true) {
        return next(new AuthorizationError());
    }

    return next();
}

export function requireVerifiedEmail(req, res, next) {
    if (!req.auth?.sessionId) {
        return next(new AuthenticationError());
    }

    if (req.auth.emailVerified !== true) {
        return next(new AuthorizationError());
    }

    return next();
}
