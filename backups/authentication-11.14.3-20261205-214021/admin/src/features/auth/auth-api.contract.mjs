import {
    evaluateSession,
} from './auth-session.core.mjs';

export const AUTH_ENDPOINTS = Object.freeze({
    login: ['POST', '/login'],
    identity: ['GET', '/me'],
    logout: ['POST', '/logout'],
    csrf: ['POST', '/csrf'],

    mfaChallenge: ['POST', '/mfa/challenge'],
    beginMfaEnrollment: ['POST', '/mfa/enroll'],
    confirmMfaEnrollment: ['POST', '/mfa/enroll/confirm'],

    requestEmailVerification:
        ['POST', '/email/verification/request'],

    resendEmailVerification:
        ['POST', '/email/verification/resend'],

    confirmEmailVerification:
        ['POST', '/email/verification/confirm'],

    changePassword: ['POST', '/password/change'],

    requestPasswordReset:
        ['POST', '/password/reset/request'],

    resendPasswordReset:
        ['POST', '/password/reset/resend'],

    confirmPasswordReset:
        ['POST', '/password/reset/confirm'],

    listSessions: ['GET', '/sessions'],
    revokeAllSessions: ['POST', '/sessions/revoke-all'],
});

for (const entry of Object.values(AUTH_ENDPOINTS)) {
    Object.freeze(entry);
}

export class AuthenticationApiError extends Error {
    constructor(code, status = null) {
        super(code);

        this.name = 'AuthenticationApiError';
        this.code = code;
        this.status = status;
    }
}

function invalidResponse() {
    return new AuthenticationApiError(
        'INVALID_AUTHENTICATION_RESPONSE',
    );
}

export function unwrapAuthResponse(payload) {
    if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload) ||
        payload.success !== true ||
        !payload.data ||
        typeof payload.data !== 'object'
    ) {
        throw invalidResponse();
    }

    return payload.data;
}

export function validatePublicId(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(value)
    ) {
        throw invalidResponse();
    }

    return value;
}

export function validateCsrfToken(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(value)
    ) {
        throw invalidResponse();
    }

    return value;
}

export function normalizeIdentity(actorType, payload) {
    const identity = unwrapAuthResponse(payload);

    if (
        !['client', 'admin'].includes(actorType) ||
        identity.actorType !== actorType
    ) {
        throw invalidResponse();
    }

    const session = {
        actorType,
        actorPublicId: validatePublicId(
            identity.publicId,
        ),

        mfaRequired: identity.mfaRequired,
        mfaVerified: identity.mfaVerified,

        emailVerificationRequired:
            identity.emailVerificationRequired,

        emailVerified: identity.emailVerified,

        mustChangePassword:
            identity.passwordChangeRequired,
    };

    const evaluated = evaluateSession(
        actorType,
        session,
    );

    if (
        typeof identity.fullyAuthenticated !== 'boolean' ||
        evaluated.isAuthenticated !==
            identity.fullyAuthenticated
    ) {
        throw invalidResponse();
    }

    if (
        !Array.isArray(identity.permissions) ||
        (!evaluated.isAuthenticated &&
            identity.permissions.length !== 0)
    ) {
        throw invalidResponse();
    }

    const permissions = identity.permissions.map(
        permission => {
            if (
                !permission ||
                typeof permission.code !== 'string' ||
                !permission.code ||
                permission.code.length > 160
            ) {
                throw invalidResponse();
            }

            return Object.freeze({
                code: permission.code,
                resource: permission.resource,
                action: permission.action,
                accessScope: permission.accessScope,
            });
        },
    );

    return Object.freeze({
        session: Object.freeze(session),

        sessionPublicId: validatePublicId(
            identity.sessionPublicId,
        ),

        permissions: Object.freeze(permissions),
    });
}

export function normalizeLogin(payload) {
    const data = unwrapAuthResponse(payload);

    if (
        !data.account ||
        typeof data.mfaEnrollmentRequired !== 'boolean'
    ) {
        throw invalidResponse();
    }

    return Object.freeze({
        actorPublicId: validatePublicId(
            data.account.publicId,
        ),

        sessionPublicId: validatePublicId(
            data.sessionPublicId,
        ),

        mfaEnrollmentRequired:
            data.mfaEnrollmentRequired,

        csrfToken: validateCsrfToken(
            data.csrfToken,
        ),
    });
}

export function normalizeLoginCredentials(input) {
    if (
        !input ||
        typeof input.email !== 'string' ||
        typeof input.password !== 'string'
    ) {
        throw new AuthenticationApiError(
            'INVALID_CREDENTIAL_INPUT',
        );
    }

    const email = input.email.trim();

    if (
        !email ||
        email.length > 254 ||
        !input.password ||
        input.password.length > 1024
    ) {
        throw new AuthenticationApiError(
            'INVALID_CREDENTIAL_INPUT',
        );
    }

    return {
        email,
        password: input.password,
    };
}

export function normalizeMfaChallenge(input) {
    if (
        typeof input?.code === 'string' &&
        /^\d{6}$/.test(input.code) &&
        input.recoveryCode === undefined
    ) {
        return { code: input.code };
    }

    if (
        input?.code === undefined &&
        typeof input?.recoveryCode === 'string' &&
        input.recoveryCode.length > 0 &&
        input.recoveryCode.length <= 128
    ) {
        return {
            recoveryCode: input.recoveryCode,
        };
    }

    throw new AuthenticationApiError(
        'INVALID_MFA_INPUT',
    );
}

export function passwordResetRequest(email) {
    if (
        typeof email !== 'string' ||
        !email.trim() ||
        email.trim().length > 254
    ) {
        throw new AuthenticationApiError(
            'INVALID_EMAIL_INPUT',
        );
    }

    return { email: email.trim() };
}

export function passwordResetConfirmation({
    token,
    password,
} = {}) {
    if (
        typeof token !== 'string' ||
        !token ||
        token.length > 2048 ||
        typeof password !== 'string' ||
        !password ||
        password.length > 1024
    ) {
        throw new AuthenticationApiError(
            'INVALID_PASSWORD_RESET_INPUT',
        );
    }

    return { token, password };
}