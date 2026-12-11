import {
    SAFE_METHODS,
    getInterfaceOrigins,
} from '../config/security.config.js';

import {
    CsrfError,
} from '../errors/index.js';

export function requireTrustedOrigin(apiInterface) {
    const origins = new Set(
        getInterfaceOrigins(apiInterface),
    );

    return function trustedOriginMiddleware(req, res, next) {
        if (SAFE_METHODS.includes(req.method)) {
            return next();
        }

        const origin = req.get('Origin');

        if (origin && origins.has(origin)) {
            return next();
        }

        return next(new CsrfError());
    };
}
