import { randomInt } from 'node:crypto';

import {
    AUTH_CODE_LENGTH,
    RESET_TOKEN_BYTES,
    SESSION_TOKEN_BYTES,
} from '../constants/auth.constants.js';

import {
    generateRandomBase64Url,
    hmacSha256,
    constantTimeEqual,
} from './crypto.utils.js';

export function generateSessionToken() {
    return generateRandomBase64Url(SESSION_TOKEN_BYTES);
}

export function generateResetToken() {
    return generateRandomBase64Url(RESET_TOKEN_BYTES);
}

export function generateVerificationCode(
    length = AUTH_CODE_LENGTH,
) {
    if (
        !Number.isSafeInteger(length) ||
        length < 4 ||
        length > 9
    ) {
        throw new RangeError('Invalid verification code length.');
    }

    return String(
        randomInt(0, 10 ** length),
    ).padStart(length, '0');
}

export function hashToken(token, pepper) {
    if (
        typeof token !== 'string' ||
        token.length === 0
    ) {
        throw new TypeError('Invalid token.');
    }

    return hmacSha256(token, pepper);
}

export function verifyTokenHash(token, expectedHash, pepper) {
    if (
        typeof token !== 'string' ||
        token.length === 0 ||
        typeof expectedHash !== 'string'
    ) {
        return false;
    }

    return constantTimeEqual(
        hashToken(token, pepper),
        expectedHash,
    );
}

export function hashVerificationCode(
    code,
    purpose,
    subject,
    pepper,
) {
    if (
        typeof code !== 'string' ||
        !/^\d{4,9}$/.test(code)
    ) {
        throw new TypeError('Invalid verification code.');
    }

    if (
        typeof purpose !== 'string' ||
        purpose.length === 0 ||
        typeof subject !== 'string' ||
        subject.length === 0
    ) {
        throw new TypeError('Code context is required.');
    }

    return hmacSha256(
        JSON.stringify([purpose, subject, code]),
        pepper,
    );
}

export function isTokenExpired(expiresAt, now = Date.now()) {
    const expiration = new Date(expiresAt).getTime();

    if (
        !Number.isFinite(expiration) ||
        !Number.isFinite(now)
    ) {
        return true;
    }

    return expiration <= now;
}
