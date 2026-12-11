import {
    AuthenticationError,
    AuthorizationError,
} from '../errors/index.js';

export function requirePermission(
    resource,
    action,
    accessScope = 'all',
) {
    if (
        typeof resource !== 'string' ||
        typeof action !== 'string' ||
        !['own', 'assigned', 'all'].includes(accessScope)
    ) {
        throw new TypeError('Invalid permission requirement.');
    }

    return function permissionMiddleware(req, res, next) {
        if (!req.auth?.actorId) {
            return next(new AuthenticationError());
        }

        const permissions = req.auth.permissions;

        if (!Array.isArray(permissions)) {
            return next(new AuthorizationError());
        }

        if (
            req.auth.actorType === 'client' &&
            accessScope !== 'own'
        ) {
            return next(new AuthorizationError());
        }

        const permitted = permissions.some((permission) =>
            permission.resource === resource &&
            permission.action === action &&
            permission.accessScope === accessScope
        );

        if (!permitted) {
            return next(new AuthorizationError());
        }

        return next();
    };
}

export function requireOwnership(resolveOwnerId) {
    if (typeof resolveOwnerId !== 'function') {
        throw new TypeError('Ownership resolver is required.');
    }

    return async function ownershipMiddleware(req, res, next) {
        try {
            if (!req.auth?.actorId) {
                throw new AuthenticationError();
            }

            const ownerId = await resolveOwnerId(req);

            if (
                ownerId === null ||
                ownerId === undefined ||
                String(ownerId) !== String(req.auth.actorId)
            ) {
                throw new AuthorizationError();
            }

            next();
        } catch (error) {
            next(error);
        }
    };
}
