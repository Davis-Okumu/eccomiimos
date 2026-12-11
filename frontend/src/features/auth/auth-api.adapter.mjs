import {
    normalizeSecurityInput,
    PUBLIC_SECURITY_OPERATIONS,
    normalizeEnrollment,
    normalizeVerificationChallenge,
    normalizeRecoveryCodes,
} from './auth-security.contract.mjs';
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
            sessionPublicId: identity.sessionPublicId,
            permissions: identity.permissions,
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

    async function performSecurity(
        operation,
        input,
        expected,
    ) {
        const body = normalizeSecurityInput(
            operation,
            input,
        );

        if (
            PUBLIC_SECURITY_OPERATIONS.includes(
                operation,
            )
        ) {
            if (expected?.actor !== null) {
                throw new AuthenticationApiError(
                    'SIGN_OUT_BEFORE_PASSWORD_RECOVERY',
                );
            }

            const data = unwrapAuthResponse(
                await request(operation, body),
            );

            if (operation === 'confirmPasswordReset') {
                if (
                    data.passwordReset !== true ||
                    data.reauthenticationRequired !== true
                ) {
                    throw new AuthenticationApiError(
                        'PASSWORD_RESET_NOT_CONFIRMED',
                    );
                }

                return {
                    kind: 'anonymous',
                    details: {
                        passwordReset: true,
                    },
                };
            }

            if (data.accepted !== true) {
                throw new AuthenticationApiError(
                    'PASSWORD_RESET_REQUEST_NOT_CONFIRMED',
                );
            }

            return {
                kind: 'anonymous',
                details: {
                    accepted: true,
                },
            };
        }

        const before = await getIdentity();

        if (
            !expected?.actor ||
            before.session.actorPublicId !==
                expected.actor.actorPublicId ||
            before.sessionPublicId !==
                expected.sessionPublicId ||
            before.session.actorType !== actorType
        ) {
            throw new AuthenticationApiError(
                'SECURITY_SESSION_MISMATCH',
            );
        }

        const data = unwrapAuthResponse(
            await request(
                operation,
                body,
                true,
            ),
        );

        if (operation === 'changePassword') {
            if (
                data.passwordChanged !== true ||
                data.reauthenticationRequired !== true
            ) {
                throw new AuthenticationApiError(
                    'PASSWORD_CHANGE_NOT_CONFIRMED',
                );
            }

            return {
                kind: 'anonymous',
                details: {
                    passwordChanged: true,
                },
            };
        }

        let details = null;
        let token = getCsrfToken();

        const rotatingOperations = [
            'mfaChallenge',
            'confirmMfaEnrollment',
            'confirmEmailVerification',
        ];

        if (
            rotatingOperations.includes(operation)
        ) {
            token = validateCsrfToken(data.csrfToken);
        }

        if (operation === 'beginMfaEnrollment') {
            details = normalizeEnrollment(data);
        }

        if (
            operation === 'requestEmailVerification' ||
            operation === 'resendEmailVerification'
        ) {
            details =
                normalizeVerificationChallenge(data);
        }

        if (operation === 'confirmMfaEnrollment') {
            if (
                data.enabled !== true ||
                data.mfaVerified !== true
            ) {
                throw new AuthenticationApiError(
                    'MFA_ENROLLMENT_NOT_CONFIRMED',
                );
            }

            details = {
                recoveryCodes:
                    normalizeRecoveryCodes(
                        data.recoveryCodes,
                    ),
            };
        }

        if (
            operation === 'mfaChallenge' &&
            data.mfaVerified !== true
        ) {
            throw new AuthenticationApiError(
                'MFA_NOT_CONFIRMED',
            );
        }

        if (
            operation === 'confirmEmailVerification' &&
            data.emailVerified !== true
        ) {
            throw new AuthenticationApiError(
                'EMAIL_VERIFICATION_NOT_CONFIRMED',
            );
        }

        const after = await getIdentity();

        if (
            before.session.actorPublicId !==
                after.session.actorPublicId
        ) {
            throw new AuthenticationApiError(
                'SECURITY_IDENTITY_CHANGED',
            );
        }

        if (
            !rotatingOperations.includes(operation)
        ) {
            assertSameIdentity(before, after);
        }

        if (
            ['mfaChallenge', 'confirmMfaEnrollment']
                .includes(operation) &&
            after.session.mfaVerified !== true
        ) {
            throw new AuthenticationApiError(
                'MFA_IDENTITY_NOT_VERIFIED',
            );
        }

        if (
            operation === 'confirmEmailVerification' &&
            after.session.emailVerified !== true
        ) {
            throw new AuthenticationApiError(
                'EMAIL_IDENTITY_NOT_VERIFIED',
            );
        }

        return {
            ...sessionResult(after, token),
            details,
        };
    }

    return Object.freeze({
        restore,
        login,
        logout,
        performSecurity,

        // Prepared for controlled application workflows.
        completeMfa,
        requestReset,
        resendReset,
        confirmReset,
    });
}