import {
    AuthenticationApiError,
    normalizeMfaChallenge,
    passwordResetRequest,
} from './auth-api.contract.mjs';

function reject() {
    throw new AuthenticationApiError(
        'INVALID_SECURITY_WORKFLOW_INPUT',
    );
}

function password(value) {
    if (
        typeof value !== 'string' ||
        !value ||
        new TextEncoder().encode(value).length > 1024
    ) {
        reject();
    }

    return value;
}

function code(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{6}$/.test(value)
    ) {
        reject();
    }

    return value;
}

function challenge(value) {
    if (
        typeof value !== 'string' ||
        value.length < 32 ||
        value.length > 4096 ||
        !/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)
    ) {
        reject();
    }

    return value;
}

function uuid(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ) {
        reject();
    }

    return value;
}

export const PUBLIC_SECURITY_OPERATIONS =
    Object.freeze([
        'requestPasswordReset',
        'resendPasswordReset',
        'confirmPasswordReset',
    ]);

export function normalizeSecurityInput(
    operation,
    input = {},
) {
    switch (operation) {
        case 'mfaChallenge':
            return normalizeMfaChallenge(input);

        case 'beginMfaEnrollment':
            return {
                currentPassword:
                    password(input.currentPassword),
            };

        case 'confirmMfaEnrollment':
            return {
                currentPassword:
                    password(input.currentPassword),
                challenge: challenge(input.challenge),
                code: code(input.code),
            };

        case 'requestEmailVerification':
        case 'resendEmailVerification':
            return {};

        case 'confirmEmailVerification':
            return {
                challengeId: uuid(input.challengeId),
                code: code(input.code),
            };

        case 'changePassword': {
            const currentPassword =
                password(input.currentPassword);

            const newPassword =
                password(input.newPassword);

            if (currentPassword === newPassword) {
                reject();
            }

            return {
                currentPassword,
                newPassword,
                ...(input.code
                    ? { code: code(input.code) }
                    : {}),
            };
        }

        case 'requestPasswordReset':
        case 'resendPasswordReset':
            return passwordResetRequest(input.email);

        case 'confirmPasswordReset':
            if (
                typeof input.token !== 'string' ||
                !/^[A-Za-z0-9_-]{43}$/.test(input.token)
            ) {
                reject();
            }

            return {
                token: input.token,
                password: password(input.password),
            };

        default:
            reject();
    }
}

export function normalizeEnrollment(data) {
    if (
        typeof data?.secret !== 'string' ||
        !/^[A-Z2-7]{16,128}$/i.test(data.secret)
    ) {
        reject();
    }

    /*
     * Display the manual setup key rather than loading
     * a remote QR image containing authentication secrets.
     */
    return Object.freeze({
        secret: data.secret,
        challenge: challenge(data.challenge),
    });
}

export function normalizeVerificationChallenge(data) {
    if (
        data?.queued !== true ||
        !Number.isSafeInteger(data.expiresIn) ||
        data.expiresIn <= 0 ||
        !Number.isSafeInteger(data.resendAfter) ||
        data.resendAfter < 0
    ) {
        reject();
    }

    return Object.freeze({
        challengeId: uuid(data.challengeId),
        expiresIn: data.expiresIn,
        resendAfter: data.resendAfter,
    });
}

export function normalizeRecoveryCodes(value) {
    if (
        !Array.isArray(value) ||
        value.length === 0 ||
        value.length > 100 ||
        !value.every(item =>
            typeof item === 'string' &&
            item.length > 0 &&
            item.length <= 128
        )
    ) {
        reject();
    }

    return Object.freeze([...value]);
}