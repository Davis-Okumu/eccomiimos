import { config } from '../../config/env.js';

import {
    AuthenticationError,
} from '../../errors/index.js';

import {
    setSessionCookie,
    clearSessionCookie,
} from '../../utils/session-cookie.utils.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

export function assertHttpActorType(actorType) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid authentication interface.');
    }
}

export function getRequestAuthentication(req, actorType) {
    assertHttpActorType(actorType);

    const auth = req.auth;

    if (
        !auth ||
        auth.actorType !== actorType ||
        !auth.actorId ||
        !auth.sessionId ||
        !auth.sessionPublicId
    ) {
        throw new AuthenticationError();
    }

    return auth;
}

export function getAuthenticationRequestMetadata(req) {
    const userAgent = req.get('User-Agent');

    return {
        requestId: req.id ?? null,

        ipAddress:
            typeof req.ip === 'string'
                ? req.ip
                : null,

        userAgent:
            typeof userAgent === 'string'
                ? userAgent.slice(0, 512)
                : null,
    };
}

export function serializeAuthenticatedIdentity(auth) {
    assertHttpActorType(auth.actorType);

    const mfaRequired =
        Boolean(auth.mfaRequired) ||
        (
            auth.actorType === 'admin' &&
            config.auth.admin.mfaRequired
        );

    const emailVerificationRequired =
        auth.actorType === 'client' &&
        config.auth.client.emailVerificationRequired &&
        !auth.emailVerified;

    const passwordChangeRequired =
        Boolean(auth.mustChangePassword);

    const fullyAuthenticated =
        !passwordChangeRequired &&
        (!mfaRequired || auth.mfaVerified) &&
        !emailVerificationRequired;

    return {
        actorType: auth.actorType,
        publicId: auth.actorPublicId,
        sessionPublicId: auth.sessionPublicId,

        mfaRequired,
        mfaVerified: Boolean(auth.mfaVerified),

        emailVerified: Boolean(auth.emailVerified),
        emailVerificationRequired,

        passwordChangeRequired,
        fullyAuthenticated,

        permissions: fullyAuthenticated
            ? auth.permissions.map((permission) => ({
                code: permission.code,
                resource: permission.resource,
                action: permission.action,
                accessScope: permission.accessScope,
            }))
            : [],
    };
}

export function sendLoginResponse(
    res,
    actorType,
    result,
) {
    assertHttpActorType(actorType);

    if (
        typeof result?.token !== 'string' ||
        typeof result?.csrfToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(result.csrfToken)
    ) {
        throw new TypeError('Invalid session issuance result.');
    }

    const data = {
        account: {
            publicId: result.account.publicId,
            firstName: result.account.firstName,
            lastName: result.account.lastName,
            email: result.account.email,
        },

        sessionPublicId: result.sessionPublicId,

        mfaRequired: Boolean(result.mfaRequired),

        mfaEnrollmentRequired:
            Boolean(result.mfaEnrollmentRequired),

        emailVerificationRequired:
            Boolean(result.emailVerificationRequired),

        passwordChangeRequired:
            Boolean(result.passwordChangeRequired),

        fullyAuthenticated:
            Boolean(result.fullyAuthenticated),

        csrfToken: result.csrfToken,
    };

    res.setHeader('Cache-Control', 'no-store');

    setSessionCookie(
        res,
        actorType,
        result.token,
    );

    return sendSuccess(res, data);
}

export function sendSignedOutResponse(
    res,
    actorType,
    data,
) {
    assertHttpActorType(actorType);

    res.setHeader('Cache-Control', 'no-store');

    clearSessionCookie(res, actorType);

    return sendSuccess(res, data);
}