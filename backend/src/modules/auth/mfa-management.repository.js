import {
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

export function removeMfaMethod(
    actorType,
    accountId,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    const { prefix, owner } = getIdentityTables(
        actorType,
    );

    return executeMutation(
        `DELETE FROM ${prefix}_mfa_methods
         WHERE ${owner} = ?
           AND method_type = 'totp'
           AND is_enabled = 1`,
        [accountId],
        connection,
    );
}

export function clearSessionMfaState(
    auth,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    return executeMutation(
        `UPDATE ${prefix}_sessions
         SET mfa_verified_at = NULL
         WHERE id = ?
           AND ${owner} = ?
           AND csrf_token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            auth.sessionId,
            auth.actorId,
            auth.csrfTokenHash,
        ],
        connection,
    );
}