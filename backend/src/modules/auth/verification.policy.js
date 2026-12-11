import { config } from '../../config/env.js';

import {
    generateVerificationCode,
    hashVerificationCode,
} from '../../utils/token.utils.js';

import {
    constantTimeEqual,
} from '../../utils/crypto.utils.js';

import {
    getIdentityTables,
} from './auth.repository.js';

export const VERIFICATION_PURPOSES = Object.freeze({
    EMAIL_VERIFICATION: 'email_verification',
});

export const VERIFICATION_POLICY = Object.freeze({
    codeLength: 6,
    resendCooldownSeconds: 60,
    requestWindowSeconds: 3600,
    maximumRequestsPerWindow: 5,
});

export function getEmailVerificationPolicy(actorType) {
    getIdentityTables(actorType);

    return Object.freeze({
        purpose: VERIFICATION_PURPOSES.EMAIL_VERIFICATION,
        codeLength: VERIFICATION_POLICY.codeLength,
        ttlSeconds: config.auth.codes.ttlSeconds,
        maximumAttempts: config.auth.codes.maxAttempts,
        resendCooldownSeconds:
            VERIFICATION_POLICY.resendCooldownSeconds,
        requestWindowSeconds:
            VERIFICATION_POLICY.requestWindowSeconds,
        maximumRequestsPerWindow:
            VERIFICATION_POLICY.maximumRequestsPerWindow,
    });
}

export function createEmailVerificationCode() {
    return generateVerificationCode(
        VERIFICATION_POLICY.codeLength,
    );
}

export function createVerificationSubject({
    actorType,
    accountId,
    challengeId,
    destination,
}) {
    getIdentityTables(actorType);

    if (
        !accountId ||
        typeof challengeId !== 'string' ||
        typeof destination !== 'string' ||
        destination.length === 0
    ) {
        throw new TypeError(
            'Invalid email verification context.',
        );
    }

    return JSON.stringify([
        actorType,
        String(accountId),
        challengeId,
        destination,
    ]);
}

export function hashEmailVerificationCode({
    actorType,
    accountId,
    challengeId,
    destination,
    code,
}) {
    if (
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code)
    ) {
        throw new TypeError(
            'Invalid email verification code.',
        );
    }

    const subject = createVerificationSubject({
        actorType,
        accountId,
        challengeId,
        destination,
    });

    return hashVerificationCode(
        code,
        VERIFICATION_PURPOSES.EMAIL_VERIFICATION,
        subject,
        config.security.authCodePepper,
    );
}

export function verifyEmailVerificationCode({
    actorType,
    accountId,
    challengeId,
    destination,
    code,
    expectedHash,
}) {
    if (
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code) ||
        typeof expectedHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(expectedHash)
    ) {
        return false;
    }

    const actualHash = hashEmailVerificationCode({
        actorType,
        accountId,
        challengeId,
        destination,
        code,
    });

    return constantTimeEqual(
        actualHash,
        expectedHash,
    );
}
