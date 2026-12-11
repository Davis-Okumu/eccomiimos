import { config } from '../../config/env.js';

import {
    executeMutation,
} from '../../database/index.js';

import {
    AuthenticationError,
} from '../../errors/index.js';

import {
    generateSessionToken,
    hashToken,
} from '../../utils/token.utils.js';

import {
    generateCsrfToken,
    hashCsrfToken,
} from '../../utils/csrf.utils.js';

import {
    getIdentityTables,
} from './auth.repository.js';

export async function rotateAuthenticatedSession(
    auth,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction connection required.');
    }

    if (
        !auth?.actorId ||
        !auth?.sessionId ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    const token = generateSessionToken();
    const csrfToken = generateCsrfToken();

    const tokenHash = hashToken(
        token,
        config.security.sessionTokenPepper,
    );

    const csrfTokenHash = hashCsrfToken(csrfToken);

    const result = await executeMutation(
        `UPDATE ${prefix}_sessions
         SET token_hash = ?,
             csrf_token_hash = ?,
             last_activity_at = UTC_TIMESTAMP(6)
         WHERE id = ?
           AND ${owner} = ?
           AND csrf_token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)
           AND last_activity_at >
               TIMESTAMPADD(
                   SECOND, -?, UTC_TIMESTAMP(6)
               )`,
        [
            tokenHash,
            csrfTokenHash,
            auth.sessionId,
            auth.actorId,
            auth.csrfTokenHash,
            config.auth[auth.actorType].idleSeconds,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new AuthenticationError();
    }

    // Internal transport credentials.
    // Controllers must place token in an HttpOnly cookie.
    // Never include token in JSON responses or audit logs.
    return {
        token,
        csrfToken,
    };
}