import { config } from '../config/env.js';

import {
    SAFE_METHODS,
} from '../config/security.config.js';

import {
    AuthenticationError,
    CsrfError,
} from '../errors/index.js';

import {
    verifyCsrfToken,
} from '../utils/csrf.utils.js';

export function requireCsrf(req, res, next) {
    if (
        !config.security.csrfEnabled ||
        SAFE_METHODS.includes(req.method)
    ) {
        return next();
    }

    if (!req.auth?.sessionId) {
        return next(new AuthenticationError());
    }

    const token = req.get('X-CSRF-Token');

    if (
        !verifyCsrfToken(
            token,
            req.auth.csrfTokenHash,
        )
    ) {
        return next(new CsrfError());
    }

    return next();
}
