import { config } from '../../config/env.js';

import {
    queryOne,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

import {
    REAUTHENTICATION_POLICY,
} from './reauthentication.policy.js';

export function lockReauthenticationSession(
    auth,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction required.');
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
            expires_at
         FROM ${prefix}_sessions
         WHERE id = ?
           AND ${owner} = ?
           AND csrf_token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)
           AND last_activity_at >
               TIMESTAMPADD(
                   SECOND,
                   -?,
                   UTC_TIMESTAMP(6)
               )
         FOR UPDATE`,
        [
            auth.sessionId,
            auth.actorId,
            auth.csrfTokenHash,
            config.auth[auth.actorType].idleSeconds,
        ],
        connection,
    );
}

export async function countReauthenticationFailures(
    actorType,
    accountId,
    connection,
) {
    const { prefix, owner } = getIdentityTables(
        actorType,
    );

    const result = await queryOne(
        `SELECT COUNT(*) AS total
         FROM ${prefix}_login_attempts
         WHERE ${owner} = ?
           AND outcome = 'failure'
           AND failure_code =
               'INVALID_REAUTHENTICATION'
           AND attempted_at >
               TIMESTAMPADD(
                   SECOND,
                   -?,
                   UTC_TIMESTAMP(6)
               )`,
        [
            accountId,
            REAUTHENTICATION_POLICY.attemptWindowSeconds,
        ],
        connection,
    );

    return Number(result?.total ?? 0);
}

export function getReauthenticationLockState(
    actorType,
    accountId,
    connection,
) {
    const { accounts } = getIdentityTables(actorType);

    return queryOne(
        `SELECT
            locked_until > UTC_TIMESTAMP(6) AS locked
         FROM ${accounts}
         WHERE id = ?`,
        [accountId],
        connection,
    );
}