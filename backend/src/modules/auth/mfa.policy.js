import { config } from '../../config/env.js';

export const MFA_POLICY = Object.freeze({
    method: 'totp',
    algorithm: 'sha1',
    digits: 6,
    period: 30,
    epochTolerance: 30,
    secretBytes: 20,
    recoveryCodeBytes: 16,
    enrollmentLifetimeSeconds: 600,
    challengeLifetimeSeconds: 600,
    maximumAttempts: 5,
    encryptionKeyVersion: 1,
});

export function isMfaMandatory(actorType, account) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid identity interface.');
    }

    return Boolean(account.mfa_required) ||
        (
            actorType === 'admin' &&
            config.auth.admin.mfaRequired
        );
}

export function createMfaEncryptionContext(
    actorType,
    accountId,
) {
    if (
        !['admin', 'client'].includes(actorType) ||
        !/^\d+$/.test(String(accountId))
    ) {
        throw new TypeError('Invalid MFA context.');
    }

    return `mfa:${actorType}:${accountId}:totp`;
}