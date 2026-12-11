import { verify } from 'otplib';

import { config } from '../../config/env.js';

import {
    decryptText,
} from '../../utils/crypto.utils.js';

import {
    consumeMfaTimeStep,
} from './mfa.repository.js';

import {
    MFA_POLICY,
    createMfaEncryptionContext,
} from './mfa.policy.js';

export async function verifyFreshMfaProof({
    auth,
    method,
    code,
    connection,
}) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    if (
        !method ||
        Number(method.is_enabled) !== 1 ||
        Number(method.encryption_key_version) !== 1 ||
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code)
    ) {
        return false;
    }

    const secret = decryptText(
        method.encrypted_secret,
        config.security.encryptionKey,
        createMfaEncryptionContext(
            auth.actorType,
            auth.actorId,
        ),
    );

    const options = {
        strategy: 'totp',
        secret,
        token: code,
        algorithm: MFA_POLICY.algorithm,
        digits: MFA_POLICY.digits,
        period: MFA_POLICY.period,
        epochTolerance: MFA_POLICY.epochTolerance,
    };

    if (method.last_used_counter !== null) {
        const counter = Number(
            method.last_used_counter,
        );

        if (
            !Number.isSafeInteger(counter) ||
            counter < 0
        ) {
            throw new Error('Invalid stored MFA counter.');
        }

        options.afterTimeStep = counter;
    }

    const result = await verify(options);

    if (
        result.valid !== true ||
        !Number.isSafeInteger(result.timeStep) ||
        result.timeStep < 0
    ) {
        return false;
    }

    const consumed = await consumeMfaTimeStep(
        auth.actorType,
        auth.actorId,
        result.timeStep,
        connection,
    );

    return consumed.affectedRows === 1;
}