import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    readSessionCookie,
} from '../../../utils/session-cookie.utils.js';

import {
    sendSuccess,
} from '../../../utils/response.utils.js';

import {
    getRequestAuthentication,
} from '../auth-http.utils.js';

import {
    preventAuthenticationCaching,
} from '../auth-http-session.utils.js';

import {
    recoverSessionCsrfToken,
} from '../csrf.service.js';

const ACTOR_TYPE = 'client';

/**
 * Recover the current session's CSRF credential.
 *
 * Required route middleware:
 *
 * - Trusted origin enforcement.
 * - Authentication rate limiting.
 * - Actor-specific session authentication.
 *
 * The existing CSRF token must not be required for
 * this particular recovery endpoint.
 */
export async function recoverCsrfTokenController(
    req,
    res,
) {
    preventAuthenticationCaching(res);

    const auth = getRequestAuthentication(
        req,
        ACTOR_TYPE,
    );

    const sessionToken = readSessionCookie(
        req,
        ACTOR_TYPE,
    );

    if (!sessionToken) {
        throw new AuthenticationError();
    }

    const result = await recoverSessionCsrfToken({
        auth,
        sessionToken,
    });

    if (
        typeof result?.csrfToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(result.csrfToken)
    ) {
        throw new TypeError(
            'Invalid CSRF recovery result.',
        );
    }

    return sendSuccess(res, {
        csrfToken: result.csrfToken,
    });
}