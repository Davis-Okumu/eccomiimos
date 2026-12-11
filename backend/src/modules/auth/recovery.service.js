import {
    randomBytes,
    randomUUID,
} from 'node:crypto';

import { config } from '../../config/env.js';

import { hashToken } from '../../utils/token.utils.js';

import {
    invalidateRecoveryCodes,
    insertRecoveryCode,
    consumeRecoveryCode,
} from './mfa.repository.js';

import { MFA_POLICY } from './mfa.policy.js';

function normalizeRecoveryCode(code) {
    if (typeof code !== 'string') {
        return null;
    }

    const normalized = code
        .trim()
        .replace(/-/g, '')
        .toUpperCase();

    return /^[A-F0-9]{32}$/.test(normalized)
        ? normalized
        : null;
}

function hashRecoveryCode(actorType, accountId, code) {
    return hashToken(
        `mfa-recovery:${actorType}:${accountId}:${code}`,
        config.security.authCodePepper,
    );
}

export async function generateRecoveryCodeBatch(
    actorType,
    accountId,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    const batchId = randomUUID();
    const codes = [];

    await invalidateRecoveryCodes(
        actorType,
        accountId,
        connection,
    );

    for (
        let index = 0;
        index < config.auth.mfa.recoveryCodeCount;
        index += 1
    ) {
        const code = randomBytes(
            MFA_POLICY.recoveryCodeBytes,
        ).toString('hex').toUpperCase();

        await insertRecoveryCode(
            actorType,
            accountId,
            hashRecoveryCode(actorType, accountId, code),
            batchId,
            connection,
        );

        codes.push(
            code.match(/.{1,8}/g).join('-'),
        );
    }

    return {
        batchId,
        recoveryCodes: codes,
    };
}

export async function verifyAndConsumeRecoveryCode(
    actorType,
    accountId,
    code,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    const normalized = normalizeRecoveryCode(code);

    if (!normalized) {
        return false;
    }

    const result = await consumeRecoveryCode(
        actorType,
        accountId,
        hashRecoveryCode(
            actorType,
            accountId,
            normalized,
        ),
        connection,
    );

    return result.affectedRows === 1;
}