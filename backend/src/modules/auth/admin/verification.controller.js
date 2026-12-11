import {
    requestAdministratorEmailVerification,
    resendAdministratorEmailVerification,
    confirmAdministratorEmailVerification,
} from './verification.service.js';

import {
    getRequestAuthentication,
} from '../auth-http.utils.js';

import {
    preventAuthenticationCaching,
    sendRotatedSessionResponse,
} from '../auth-http-session.utils.js';

import {
    sendAccepted,
} from '../../../utils/response.utils.js';

const ACTOR_TYPE = 'admin';

/**
 * Resolve the authenticated actor from the server-side
 * session context.
 *
 * The account identifier and verification destination
 * must never be accepted from the request body.
 */
function getVerificationRequest(req, res) {
    preventAuthenticationCaching(res);

    return {
        auth: getRequestAuthentication(
            req,
            ACTOR_TYPE,
        ),

        requestId: req.id ?? null,
    };
}

/**
 * Return only the public verification challenge fields.
 *
 * Verification codes, code hashes, account database
 * identifiers and encrypted delivery payloads remain
 * internal to the authentication services.
 */
function sendVerificationQueuedResponse(
    res,
    result,
) {
    if (
        result?.queued !== true ||
        typeof result.challengeId !== 'string' ||
        typeof result.destination !== 'string' ||
        !Number.isSafeInteger(result.expiresIn) ||
        result.expiresIn <= 0 ||
        !Number.isSafeInteger(result.resendAfter) ||
        result.resendAfter < 0
    ) {
        throw new TypeError(
            'Invalid email verification delivery result.',
        );
    }

    preventAuthenticationCaching(res);

    return sendAccepted(res, {
        challengeId: result.challengeId,
        queued: true,
        destination: result.destination,
        expiresIn: result.expiresIn,
        resendAfter: result.resendAfter,
    });
}

/**
 * Request an email verification challenge.
 */
export async function requestEmailVerificationController(
    req,
    res,
) {
    const context = getVerificationRequest(
        req,
        res,
    );

    const result = await requestAdministratorEmailVerification(
        context,
    );

    return sendVerificationQueuedResponse(
        res,
        result,
    );
}

/**
 * Resend an email verification challenge.
 *
 * The existing service enforces cooldowns, request
 * limits and previous challenge invalidation.
 */
export async function resendEmailVerificationController(
    req,
    res,
) {
    const context = getVerificationRequest(
        req,
        res,
    );

    const result = await resendAdministratorEmailVerification(
        context,
    );

    return sendVerificationQueuedResponse(
        res,
        result,
    );
}

/**
 * Confirm an email verification challenge.
 *
 * Successful confirmation rotates session credentials.
 * The session token is delivered through the configured
 * HTTP-only session cookie.
 */
export async function confirmEmailVerificationController(
    req,
    res,
) {
    const context = getVerificationRequest(
        req,
        res,
    );

    const {
        challengeId,
        code,
    } = req.validated.body;

    const result = await confirmAdministratorEmailVerification({
        ...context,
        challengeId,
        code,
    });

    return sendRotatedSessionResponse(
        res,
        ACTOR_TYPE,
        result,
        {
            emailVerified: true,

            emailVerificationRequired:
                Boolean(
                    result.emailVerificationRequired,
                ),

            mfaRequired:
                Boolean(result.mfaRequired),

            mfaVerified:
                Boolean(result.mfaVerified),

            passwordChangeRequired:
                Boolean(
                    result.passwordChangeRequired,
                ),
        },
    );
}