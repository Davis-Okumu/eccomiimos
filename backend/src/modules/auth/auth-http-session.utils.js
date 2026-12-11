import {
    assertHttpActorType,
} from './auth-http.utils.js';

import {
    setSessionCookie,
} from '../../utils/session-cookie.utils.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

export function preventAuthenticationCaching(res) {
    res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, private',
    );

    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
}

export function sendRotatedSessionResponse(
    res,
    actorType,
    credentials,
    data = {},
) {
    assertHttpActorType(actorType);

    if (
        typeof credentials?.token !== 'string' ||
        !/^[A-Za-z0-9_-]{32,256}$/.test(
            credentials.token,
        ) ||
        typeof credentials?.csrfToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(
            credentials.csrfToken,
        )
    ) {
        throw new TypeError(
            'Invalid rotated session credentials.',
        );
    }

    if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data)
    ) {
        throw new TypeError(
            'Invalid authentication response data.',
        );
    }

    const forbiddenFields = [
        'token',
        'tokenHash',
        'csrfTokenHash',
        'passwordHash',
        'encryptedSecret',
        'encryptedPayload',
        'actorId',
        'sessionId',
    ];

    for (const field of forbiddenFields) {
        if (
            Object.prototype.hasOwnProperty.call(
                data,
                field,
            )
        ) {
            throw new TypeError(
                'Unsafe authentication response field.',
            );
        }
    }

    preventAuthenticationCaching(res);

    setSessionCookie(
        res,
        actorType,
        credentials.token,
    );

    return sendSuccess(res, {
        ...data,
        csrfToken: credentials.csrfToken,
    });
}

export function serializeRecoveryCodes(codes) {
    if (
        !Array.isArray(codes) ||
        codes.length === 0 ||
        !codes.every(
            (code) =>
                typeof code === 'string' &&
                code.length > 0 &&
                code.length <= 128,
        )
    ) {
        throw new TypeError(
            'Invalid recovery code response.',
        );
    }

    return [...codes];
}

export function sendMfaEnrollmentResponse(
    res,
    result,
) {
    if (
        typeof result?.secret !== 'string' ||
        !result.secret ||
        typeof result?.qrCode !== 'string' ||
        typeof result?.challenge !== 'string' ||
        !result.challenge
    ) {
        throw new TypeError(
            'Invalid MFA enrollment response.',
        );
    }

    preventAuthenticationCaching(res);

    const data = {
        secret: result.secret,
        qrCode: result.qrCode,
        challenge: result.challenge,
    };

    if (result.expiresAt !== undefined) {
        data.expiresAt = result.expiresAt;
    }

    if (result.expiresInSeconds !== undefined) {
        data.expiresInSeconds =
            result.expiresInSeconds;
    }

    return sendSuccess(res, data);
}