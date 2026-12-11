import { config } from '../../config/env.js';

import {
    executeMutation,
} from '../../database/index.js';

import {
    AuthenticationError,
} from '../../errors/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

const HASH_PATTERN = /^[a-f0-9]{64}$/i;

/**
 * Replace the CSRF hash belonging to a currently valid
 * authenticated session.
 *
 * The caller must hold the account lock and provide
 * the original session token hash.
 */
export async function replaceSessionCsrfHash(
    auth,
    sessionTokenHash,
    nextCsrfTokenHash,
    connection,
) {
    if (!connection) {
        throw new TypeError(
            'Transaction connection required.',
        );
    }

    if (
        !auth ||
        !['admin', 'client'].includes(auth.actorType) ||
        !/^[1-9]\d*$/.test(String(auth.actorId)) ||
        !/^[1-9]\d*$/.test(String(auth.sessionId)) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !HASH_PATTERN.test(auth.csrfTokenHash) ||
        typeof sessionTokenHash !== 'string' ||
        !HASH_PATTERN.test(sessionTokenHash) ||
        typeof nextCsrfTokenHash !== 'string' ||
        !HASH_PATTERN.test(nextCsrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    const idleSeconds =
        config.auth[auth.actorType].idleSeconds;

    const result = await executeMutation(
        `UPDATE ${prefix}_sessions
         SET csrf_token_hash = ?
         WHERE id = ?
           AND ${owner} = ?
           AND token_hash = ?
           AND csrf_token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)
           AND last_activity_at >
               TIMESTAMPADD(
                   SECOND, -?, UTC_TIMESTAMP(6)
               )`,
        [
            nextCsrfTokenHash,
            auth.sessionId,
            auth.actorId,
            sessionTokenHash,
            auth.csrfTokenHash,
            idleSeconds,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new AuthenticationError();
    }

    return true;
}