import { randomUUID } from 'node:crypto';

import {
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

export function replaceActiveMfaMethod({
    auth,
    method,
    encryptedSecret,
    timeStep,
    connection,
}) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    if (
        !method ||
        Number(method.is_enabled) !== 1 ||
        !Number.isSafeInteger(timeStep) ||
        timeStep < 0
    ) {
        throw new TypeError(
            'Invalid MFA replacement state.',
        );
    }

    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    return executeMutation(
        `UPDATE ${prefix}_mfa_methods
         SET public_id = ?,
             encrypted_secret = ?,
             encryption_key_version = 1,
             verified_at = UTC_TIMESTAMP(6),
             last_used_at = UTC_TIMESTAMP(6),
             last_used_counter = ?,
             disabled_at = NULL,
             updated_at = UTC_TIMESTAMP(6)
         WHERE id = ?
           AND ${owner} = ?
           AND public_id = ?
           AND method_type = 'totp'
           AND is_enabled = 1
           AND encrypted_secret = ?`,
        [
            randomUUID(),
            encryptedSecret,
            timeStep,
            method.id,
            auth.actorId,
            method.public_id,
            method.encrypted_secret,
        ],
        connection,
    );
}

export function incrementIdentitySecurityVersion(
    auth,
    accountVersion,
    connection,
) {
    if (!connection) {
        throw new TypeError('Transaction required.');
    }

    const { accounts } = getIdentityTables(
        auth.actorType,
    );

    return executeMutation(
        `UPDATE ${accounts}
         SET row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'active'
           AND archived_at IS NULL
           AND (
               locked_until IS NULL
               OR locked_until <= UTC_TIMESTAMP(6)
           )`,
        [
            auth.actorId,
            accountVersion,
        ],
        connection,
    );
}