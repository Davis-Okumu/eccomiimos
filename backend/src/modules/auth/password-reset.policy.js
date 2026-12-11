import {
    randomBytes,
    createHmac,
} from 'node:crypto';

import { config } from '../../config/env.js';

import {
    constantTimeEqual,
} from '../../utils/crypto.utils.js';

export const PASSWORD_RESET_POLICY = Object.freeze({
    tokenBytes: 32,
    tokenLength: 43,
    requestWindowSeconds: 3600,
    maximumRequestsPerWindow: 5,
    resendCooldownSeconds: 60,
    minimumTokenLifetimeSeconds: 60,
    maximumTokenLifetimeSeconds: 3600,
});

export const PASSWORD_RESET_REQUEST_RESPONSE =
    Object.freeze({
        accepted: true,
        message:
            'If an eligible account exists, password reset instructions will be sent.',
    });

export function assertPasswordResetActorType(
    actorType,
) {
    if (
        !['admin', 'client'].includes(actorType)
    ) {
        throw new TypeError(
            'Unsupported password recovery interface.',
        );
    }

    return actorType;
}

export function getPasswordResetPolicy(
    actorType,
) {
    assertPasswordResetActorType(actorType);

    const ttlSeconds = Number(
        config.auth.passwordReset.ttlSeconds,
    );

    if (
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds <
            PASSWORD_RESET_POLICY.minimumTokenLifetimeSeconds ||
        ttlSeconds >
            PASSWORD_RESET_POLICY.maximumTokenLifetimeSeconds
    ) {
        throw new TypeError(
            'Invalid password reset lifetime configuration.',
        );
    }

    return Object.freeze({
        ...PASSWORD_RESET_POLICY,
        actorType,
        ttlSeconds,
    });
}

export function isPasswordResetToken(token) {
    return (
        typeof token === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(token)
    );
}

export function createPasswordResetToken() {
    return randomBytes(
        PASSWORD_RESET_POLICY.tokenBytes,
    ).toString('base64url');
}

export function hashPasswordResetToken(
    actorType,
    token,
) {
    assertPasswordResetActorType(actorType);

    if (!isPasswordResetToken(token)) {
        throw new TypeError(
            'Invalid password reset token format.',
        );
    }

    return createHmac(
        'sha256',
        config.security.passwordResetPepper,
    )
        .update(
            JSON.stringify([
                'password-reset',
                1,
                actorType,
                token,
            ]),
            'utf8',
        )
        .digest('hex');
}

export function verifyPasswordResetToken(
    actorType,
    token,
    expectedHash,
) {
    if (
        !isPasswordResetToken(token) ||
        typeof expectedHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(expectedHash)
    ) {
        return false;
    }

    return constantTimeEqual(
        hashPasswordResetToken(
            actorType,
            token,
        ),
        expectedHash,
    );
}

export function isPasswordResetEligible(account) {
    return Boolean(
        account &&
        account.status === 'active' &&
        account.archived_at === null &&
        account.email_verified_at !== null &&
        typeof account.password_hash === 'string' &&
        account.password_hash.length > 0,
    );
}
