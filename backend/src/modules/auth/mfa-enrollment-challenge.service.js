import { randomUUID } from 'node:crypto';

import { config } from '../../config/env.js';

import {
    AuthenticationError,
    InvalidTokenError,
} from '../../errors/index.js';

import {
    encryptText,
    decryptText,
    constantTimeEqual,
} from '../../utils/crypto.utils.js';

import {
    MFA_POLICY,
} from './mfa.policy.js';

const CHALLENGE_VERSION = 1;

const CHALLENGE_PURPOSES = new Set([
    'initial_enrollment',
    'replacement',
]);

function assertContext(auth) {
    if (
        !auth ||
        !['admin', 'client'].includes(auth.actorType) ||
        !/^\d+$/.test(String(auth.actorId)) ||
        !/^\d+$/.test(String(auth.sessionId)) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }
}

function assertPurpose(purpose) {
    if (!CHALLENGE_PURPOSES.has(purpose)) {
        throw new TypeError(
            'Invalid MFA enrollment purpose.',
        );
    }
}

function encryptionContext(auth, purpose) {
    assertContext(auth);
    assertPurpose(purpose);

    return JSON.stringify([
        'mfa-enrollment',
        CHALLENGE_VERSION,
        auth.actorType,
        String(auth.actorId),
        String(auth.sessionId),
        auth.csrfTokenHash,
        purpose,
    ]);
}

export function createEnrollmentChallenge({
    auth,
    purpose,
    secret,
    accountVersion,
    methodVersion = null,
}) {
    const context = encryptionContext(auth, purpose);

    if (
        typeof secret !== 'string' ||
        !/^[A-Z2-7]{16,128}$/.test(secret)
    ) {
        throw new TypeError(
            'Invalid authenticator secret.',
        );
    }

    if (
        !/^\d+$/.test(String(accountVersion))
    ) {
        throw new TypeError(
            'Invalid account version.',
        );
    }

    if (
        methodVersion !== null &&
        (
            typeof methodVersion !== 'string' ||
            methodVersion.length === 0 ||
            methodVersion.length > 256
        )
    ) {
        throw new TypeError(
            'Invalid MFA method version.',
        );
    }

    if (
        purpose === 'replacement' &&
        methodVersion === null
    ) {
        throw new TypeError(
            'Replacement requires an existing method version.',
        );
    }

    const issuedAt = Date.now();

    const expiresAt =
        issuedAt +
        MFA_POLICY.enrollmentLifetimeSeconds * 1000;

    const payload = {
        version: CHALLENGE_VERSION,
        challengeId: randomUUID(),
        purpose,
        actorType: auth.actorType,
        actorId: String(auth.actorId),
        sessionId: String(auth.sessionId),
        accountVersion: String(accountVersion),
        methodVersion,
        secret,
        issuedAt,
        expiresAt,
    };

    const challenge = encryptText(
        JSON.stringify(payload),
        config.security.encryptionKey,
        context,
    );

    return {
        challenge,
        expiresIn:
            MFA_POLICY.enrollmentLifetimeSeconds,
    };
}

export function readEnrollmentChallenge({
    auth,
    purpose,
    challenge,
    accountVersion,
    methodVersion = null,
}) {
    const context = encryptionContext(auth, purpose);

    if (
        typeof challenge !== 'string' ||
        challenge.length < 32 ||
        challenge.length > 4096
    ) {
        throw new InvalidTokenError();
    }

    let payload;

    try {
        payload = JSON.parse(
            decryptText(
                challenge,
                config.security.encryptionKey,
                context,
            ),
        );
    } catch {
        throw new InvalidTokenError();
    }

    const now = Date.now();

    if (
        !payload ||
        payload.version !== CHALLENGE_VERSION ||
        payload.purpose !== purpose ||
        payload.actorType !== auth.actorType ||
        payload.actorId !== String(auth.actorId) ||
        payload.sessionId !== String(auth.sessionId) ||
        payload.accountVersion !== String(accountVersion) ||
        !Number.isSafeInteger(payload.issuedAt) ||
        !Number.isSafeInteger(payload.expiresAt) ||
        payload.issuedAt > now ||
        payload.expiresAt <= now ||
        payload.expiresAt - payload.issuedAt !==
            MFA_POLICY.enrollmentLifetimeSeconds * 1000 ||
        typeof payload.secret !== 'string' ||
        !/^[A-Z2-7]{16,128}$/.test(payload.secret)
    ) {
        throw new InvalidTokenError();
    }

    const methodMatches =
        methodVersion === null
            ? payload.methodVersion === null
            : constantTimeEqual(
                payload.methodVersion,
                methodVersion,
            );

    if (!methodMatches) {
        throw new InvalidTokenError();
    }

    // Internal result only.
    // Never serialize the decrypted payload.
    return Object.freeze({
        challengeId: payload.challengeId,
        secret: payload.secret,
        purpose: payload.purpose,
        expiresAt: payload.expiresAt,
    });
}