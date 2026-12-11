import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

export function findActiveSession(
    actorType,
    tokenHash,
    idleSeconds,
    executor,
) {
    const { accounts, prefix, owner } = getIdentityTables(actorType);

    return queryOne(
        `SELECT
            s.id AS session_id,
            s.public_id AS session_public_id,
            s.${owner} AS actor_id,
            s.csrf_token_hash,
            s.mfa_verified_at,
            s.expires_at,
            a.public_id AS actor_public_id,
            a.email_verified_at,
            CASE
                WHEN a.mfa_required = 1
                  OR EXISTS (
                      SELECT 1
                      FROM ${prefix}_mfa_methods m
                      WHERE m.${owner} = a.id
                        AND m.method_type = 'totp'
                        AND m.is_enabled = 1
                  )
                THEN 1
                ELSE 0
            END AS mfa_required,
            a.must_change_password
         FROM ${prefix}_sessions s
         INNER JOIN ${accounts} a ON a.id = s.${owner}
         WHERE s.token_hash = ?
           AND s.revoked_at IS NULL
           AND s.expires_at > UTC_TIMESTAMP(6)
           AND s.last_activity_at >
               TIMESTAMPADD(SECOND, -?, UTC_TIMESTAMP(6))
           AND a.status = 'active'
           AND a.archived_at IS NULL
           AND (
               a.locked_until IS NULL
               OR a.locked_until <= UTC_TIMESTAMP(6)
           )`,
        [tokenHash, idleSeconds],
        executor,
    );
}

export function touchSession(
    actorType,
    sessionId,
    tokenHash,
    idleSeconds,
    executor,
) {
    const { accounts, prefix, owner } =
        getIdentityTables(actorType);

    if (
        typeof tokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(tokenHash)
    ) {
        throw new TypeError('Invalid session token hash.');
    }

    if (
        !Number.isSafeInteger(idleSeconds) ||
        idleSeconds <= 0
    ) {
        throw new TypeError('Invalid session idle lifetime.');
    }

    return executeMutation(
        `UPDATE ${prefix}_sessions s
         INNER JOIN ${accounts} a
             ON a.id = s.${owner}
         SET s.last_activity_at = UTC_TIMESTAMP(6)
         WHERE s.id = ?
           AND s.token_hash = ?
           AND s.revoked_at IS NULL
           AND s.expires_at > UTC_TIMESTAMP(6)
           AND s.last_activity_at >
               TIMESTAMPADD(
                   SECOND, -?, UTC_TIMESTAMP(6)
               )
           AND a.status = 'active'
           AND a.archived_at IS NULL
           AND (
               a.locked_until IS NULL
               OR a.locked_until <= UTC_TIMESTAMP(6)
           )`,
        [
            sessionId,
            tokenHash,
            idleSeconds,
        ],
        executor,
    );
}

export function listAccountSessions(actorType, accountId, executor) {
    const { prefix, owner } = getIdentityTables(actorType);

    return queryRows(
        `SELECT public_id, user_agent, authenticated_at,
                mfa_verified_at, last_activity_at, expires_at
         FROM ${prefix}_sessions
         WHERE ${owner} = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)
         ORDER BY last_activity_at DESC`,
        [accountId],
        executor,
    );
}

export function revokeAccountSession(
    actorType,
    accountId,
    publicId,
    executor,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_sessions
         SET revoked_at = UTC_TIMESTAMP(6),
             revocation_reason = 'account_requested'
         WHERE ${owner} = ?
           AND public_id = ?
           AND revoked_at IS NULL`,
        [accountId, publicId],
        executor,
    );
}

export function revokeAllAccountSessions(
    actorType,
    accountId,
    executor,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_sessions
         SET revoked_at = UTC_TIMESTAMP(6),
             revocation_reason = 'account_security'
         WHERE ${owner} = ?
           AND revoked_at IS NULL`,
        [accountId],
        executor,
    );
}