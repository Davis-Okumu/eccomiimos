import {
    loginAccount,
    logoutAccount,
    getAccountSessions,
    revokeSession,
} from '../auth.service.js';

import {
    revokeAllAdministratorSessions,
} from './session-revocation.service.js';

import {
    getRequestAuthentication,
    getAuthenticationRequestMetadata,
    serializeAuthenticatedIdentity,
    sendLoginResponse,
    sendSignedOutResponse,
} from '../auth-http.utils.js';

import {
    sendSuccess,
} from '../../../utils/response.utils.js';

const ACTOR_TYPE = 'admin';

export async function loginController(req, res) {
    const result = await loginAccount({
        actorType: ACTOR_TYPE,
        email: req.validated.body.email,
        password: req.validated.body.password,
        ...getAuthenticationRequestMetadata(req),
    });

    return sendLoginResponse(
        res,
        ACTOR_TYPE,
        result,
    );
}

export async function logoutController(req, res) {
    const auth = getRequestAuthentication(
        req,
        ACTOR_TYPE,
    );

    await logoutAccount(
        auth,
        req.id ?? null,
    );

    return sendSignedOutResponse(
        res,
        ACTOR_TYPE,
        {
            loggedOut: true,
        },
    );
}

export function getIdentityController(req, res) {
    const auth = getRequestAuthentication(
        req,
        ACTOR_TYPE,
    );

    return sendSuccess(
        res,
        serializeAuthenticatedIdentity(auth),
    );
}

export async function listSessionsController(req, res) {
    const auth = getRequestAuthentication(
        req,
        ACTOR_TYPE,
    );

    const sessions = await getAccountSessions(auth);

    return sendSuccess(res, sessions);
}

export async function revokeSessionController(req, res) {
    const auth = getRequestAuthentication(
        req,
        ACTOR_TYPE,
    );

    const { sessionId } = req.validated.params;

    const result = await revokeSession(
        auth,
        sessionId,
        req.id ?? null,
    );

    if (
        result.revoked &&
        sessionId === auth.sessionPublicId
    ) {
        return sendSignedOutResponse(
            res,
            ACTOR_TYPE,
            {
                revoked: true,
                reauthenticationRequired: true,
            },
        );
    }

    return sendSuccess(res, {
        revoked: Boolean(result.revoked),
    });
}

export async function revokeAllSessionsController(
    req,
    res,
) {
    const auth = getRequestAuthentication(
        req,
        ACTOR_TYPE,
    );

    const result = await revokeAllAdministratorSessions({
        auth,
        currentPassword:
            req.validated.body.currentPassword,
        code:
            req.validated.body.code ?? null,
        requestId: req.id ?? null,
    });

    return sendSignedOutResponse(
        res,
        ACTOR_TYPE,
        {
            revokedCount: result.revokedCount,
            reauthenticationRequired: true,
        },
    );
}