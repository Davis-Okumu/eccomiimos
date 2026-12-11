import { randomUUID } from 'node:crypto';

import { config } from '../../config/env.js';

import {
    MFA_POLICY,
} from './mfa.policy.js';

import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

export function findMfaMethod(
    actorType,
    accountId,
    connection,
    { lock = false } = {},
) {
    if (lock && !connection) {
        throw new TypeError('Transaction required.');
    }

    const { prefix, owner } = getIdentityTables(actorType);

    return queryOne(
        `SELECT *
         FROM ${prefix}_mfa_methods
         WHERE ${owner} = ?
           AND method_type = 'totp'
         ${lock ? 'FOR UPDATE' : ''}`,
        [accountId],
        connection,
    );
}

export function createMfaMethod(
    actorType,
    accountId,
    encryptedSecret,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `INSERT INTO ${prefix}_mfa_methods (
            public_id,
            ${owner},
            method_type,
            label,
            encrypted_secret,
            encryption_key_version,
            is_enabled
         ) VALUES (?, ?, 'totp', ?, ?, 1, 0)`,
        [
            randomUUID(),
            accountId,
            'Authenticator application',
            encryptedSecret,
        ],
        connection,
    );
}

export function replacePendingMfaSecret(
    actorType,
    accountId,
    encryptedSecret,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_mfa_methods
         SET encrypted_secret = ?,
             encryption_key_version = 1,
             verified_at = NULL,
             last_used_at = NULL,
             last_used_counter = NULL,
             disabled_at = NULL,
             updated_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND method_type = 'totp'
           AND is_enabled = 0`,
        [encryptedSecret, accountId],
        connection,
    );
}

export function enableMfaMethod(
    actorType,
    accountId,
    timeStep,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_mfa_methods
         SET is_enabled = 1,
             verified_at = UTC_TIMESTAMP(6),
             last_used_at = UTC_TIMESTAMP(6),
             last_used_counter = ?,
             disabled_at = NULL
         WHERE ${owner} = ?
           AND method_type = 'totp'
           AND is_enabled = 0`,
        [timeStep, accountId],
        connection,
    );
}

export function consumeMfaTimeStep(
    actorType,
    accountId,
    timeStep,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_mfa_methods
         SET last_used_counter = ?,
             last_used_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND method_type = 'totp'
           AND is_enabled = 1
           AND (
               last_used_counter IS NULL
               OR last_used_counter < ?
           )`,
        [timeStep, accountId, timeStep],
        connection,
    );
}

export function lockMfaSession(auth, connection) {
    if (!connection) {
        throw new TypeError(
            'Transaction connection required.',
        );
    }

    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    return queryOne(
        `SELECT
             id,
             public_id,
             mfa_verified_at,
             authenticated_at,
             last_activity_at,
             expires_at,
             authenticated_at >
                 TIMESTAMPADD(
                     SECOND, -?, UTC_TIMESTAMP(6)
                 ) AS challenge_fresh
         FROM ${prefix}_sessions
         WHERE id = ?
           AND ${owner} = ?
           AND csrf_token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)
           AND last_activity_at >
               TIMESTAMPADD(
                   SECOND, -?, UTC_TIMESTAMP(6)
               )
         FOR UPDATE`,
        [
            MFA_POLICY.challengeLifetimeSeconds,
            auth.sessionId,
            auth.actorId,
            auth.csrfTokenHash,
            config.auth[auth.actorType].idleSeconds,
        ],
        connection,
    );
}

export function markSessionMfaVerified(auth, connection) {
    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    return executeMutation(
        `UPDATE ${prefix}_sessions
         SET mfa_verified_at = UTC_TIMESTAMP(6),
             last_activity_at = UTC_TIMESTAMP(6)
         WHERE id = ?
           AND ${owner} = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [auth.sessionId, auth.actorId],
        connection,
    );
}

export function invalidateRecoveryCodes(
    actorType,
    accountId,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_mfa_recovery_codes
         SET invalidated_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL`,
        [accountId],
        connection,
    );
}

export function insertRecoveryCode(
    actorType,
    accountId,
    codeHash,
    batchId,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `INSERT INTO ${prefix}_mfa_recovery_codes (
            ${owner},
            code_hash,
            batch_id
         ) VALUES (?, ?, ?)`,
        [accountId, codeHash, batchId],
        connection,
    );
}

export function consumeRecoveryCode(
    actorType,
    accountId,
    codeHash,
    connection,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_mfa_recovery_codes
         SET consumed_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND code_hash = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL`,
        [accountId, codeHash],
        connection,
    );
}

export function revokeOtherMfaSessions(auth, connection) {
    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    return executeMutation(
        `UPDATE ${prefix}_sessions
         SET revoked_at = UTC_TIMESTAMP(6),
             revocation_reason = 'mfa_security_change'
         WHERE ${owner} = ?
           AND id <> ?
           AND revoked_at IS NULL`,
        [auth.actorId, auth.sessionId],
        connection,
    );
}