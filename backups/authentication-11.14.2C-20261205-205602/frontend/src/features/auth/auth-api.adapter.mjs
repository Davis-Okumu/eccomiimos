import {
    AUTH_ENDPOINTS,
    AuthenticationApiError,
    unwrapAuthResponse,
    normalizeIdentity,
    normalizeLogin,
    normalizeLoginCredentials,
    normalizeMfaChallenge,
    validateCsrfToken,
    passwordResetRequest,
    passwordResetConfirmation,
} from './auth-api.contract.mjs';

export function createAuthenticationApi({
    actorType,
    client,
    isEnabled,
    getCsrfToken,
}) {
    if (
        !['client', 'admin'].includes(actorType) ||
        typeof client?.request !== 'function' ||
        typeof isEnabled !== 'function' ||
        typeof getCsrfToken !== 'function'
    ) {
        throw new TypeError(
            'Invalid authentication API dependencies.',
        );
    }

    const namespace = `/${actorType}/auth`;

    async function request(
        operation,
        data,
        requiresCsrf = false,
    ) {
        if (isEnabled() !== true) {
            throw new AuthenticationApiError(
                'AUTHENTICATION_DISABLED',
            );
        }

        if (
            !Object.hasOwn(
                AUTH_ENDPOINTS,
                operation,
            )
        ) {
            throw new AuthenticationApiError(
                'UNSUPPORTED_AUTHENTICATION_OPERATION',
            );
        }

        const [method, path] =
            AUTH_ENDPOINTS[operation];

        const headers = {
            Accept: 'application/json',
        };

        if (requiresCsrf) {
            headers['X-CSRF-Token'] =
                validateCsrfToken(getCsrfToken());
        }

        if (data !== undefined) {
            headers['Content-Type'] =
                'application/json';
        }

        try {
            const response = await client.request({
                method,
                url: namespace + path,
                data,
                headers,
                withCredentials: true,
            });

            return response.data;
        } catch (error) {
            /*
             * Never expose an Axios error containing request
             * credentials, headers or configuration.
             */
            const status = error?.response?.status;

            throw new AuthenticationApiError(
                'AUTHENTICATION_HTTP_REQUEST_FAILED',
                Number.isInteger(status) ? status : null,
            );
        }
    }

    async function getIdentity() {
        return normalizeIdentity(
            actorType,
            await request('identity'),
        );
    }

    function assertSameIdentity(before, after) {
        if (
            before.sessionPublicId !==
                after.sessionPublicId ||
            before.session.actorPublicId !==
                after.session.actorPublicId
        ) {
            throw new AuthenticationApiError(
                'SESSION_CHANGED_DURING_RESTORATION',
            );
        }
    }

    function sessionResult(identity, csrfToken) {
        return {
            kind: 'session',
            session: identity.session,
            csrfToken: validateCsrfToken(csrfToken),
        };
    }

    async function recoverCsrf() {
        const data = unwrapAuthResponse(
            await request('csrf'),
        );

        return validateCsrfToken(data.csrfToken);
    }

    async function restore() {
        let before;

        try {
            before = await getIdentity();
        } catch (error) {
            if (
                error instanceof AuthenticationApiError &&
                error.status === 401
            ) {
                return { kind: 'anonymous' };
            }

            throw error;
        }

        const csrfToken = await recoverCsrf();
        const after = await getIdentity();

        assertSameIdentity(before, after);

        return sessionResult(after, csrfToken);
    }

    async function login(credentials) {
        const loginResult = normalizeLogin(
            await request(
                'login',
                normalizeLoginCredentials(credentials),
            ),
        );

        const identity = await getIdentity();

        if (
            identity.sessionPublicId !==
                loginResult.sessionPublicId ||
            identity.session.actorPublicId !==
                loginResult.actorPublicId
        ) {
            throw new AuthenticationApiError(
                'LOGIN_IDENTITY_MISMATCH',
            );
        }

        /*
         * /me is authoritative. A login response is not
         * sufficient to grant account access independently.
         */
        return sessionResult(
            identity,
            loginResult.csrfToken,
        );
    }

    async function logout() {
        const data = unwrapAuthResponse(
            await request(
                'logout',
                undefined,
                true,
            ),
        );

        if (data.loggedOut !== true) {
            throw new AuthenticationApiError(
                'LOGOUT_NOT_CONFIRMED',
            );
        }

        return { kind: 'anonymous' };
    }

    async function requestReset(email) {
        const data = unwrapAuthResponse(
            await request(
                'requestPasswordReset',
                passwordResetRequest(email),
            ),
        );

        if (data.accepted !== true) {
            throw new AuthenticationApiError(
                'PASSWORD_RESET_REQUEST_NOT_CONFIRMED',
            );
        }

        return {
            accepted: true,
            message:
                'If an eligible account exists, password reset instructions will be sent.',
        };
    }

    async function resendReset(email) {
        const data = unwrapAuthResponse(
            await request(
                'resendPasswordReset',
                passwordResetRequest(email),
            ),
        );

        if (data.accepted !== true) {
            throw new AuthenticationApiError(
                'PASSWORD_RESET_REQUEST_NOT_CONFIRMED',
            );
        }

        return { accepted: true };
    }

    async function confirmReset(input) {
        const data = unwrapAuthResponse(
            await request(
                'confirmPasswordReset',
                passwordResetConfirmation(input),
            ),
        );

        if (
            data.passwordReset !== true ||
            data.reauthenticationRequired !== true
        ) {
            throw new AuthenticationApiError(
                'PASSWORD_RESET_NOT_CONFIRMED',
            );
        }

        return {
            passwordReset: true,
            reauthenticationRequired: true,
        };
    }

    async function completeMfa(input) {
        const before = await getIdentity();

        const response = unwrapAuthResponse(
            await request(
                'mfaChallenge',
                normalizeMfaChallenge(input),
                true,
            ),
        );

        if (response.mfaVerified !== true) {
            throw new AuthenticationApiError(
                'MFA_NOT_CONFIRMED',
            );
        }

        const csrfToken = validateCsrfToken(
            response.csrfToken,
        );

        const after = await getIdentity();

        /*
         * MFA confirmation rotates the session.
         * The account identity, rather than the old session
         * identifier, must remain the same.
         */
        if (
            before.session.actorPublicId !==
                after.session.actorPublicId ||
            after.session.mfaVerified !== true
        ) {
            throw new AuthenticationApiError(
                'MFA_IDENTITY_MISMATCH',
            );
        }

        return sessionResult(after, csrfToken);
    }

    return Object.freeze({
        restore,
        login,
        logout,

        // Prepared for controlled application workflows.
        completeMfa,
        requestReset,
        resendReset,
        confirmReset,
    });
}