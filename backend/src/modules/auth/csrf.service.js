import { config } from '../../config/env.js';

import {
    withTransaction,
} from '../../database/index.js';

import {
    AuthenticationError,
} from '../../errors/index.js';

import {
    generateCsrfToken,
    hashCsrfToken,
} from '../../utils/csrf.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    lockAccount,
} from './auth.repository.js';

import {
    assertAccountAvailable,
} from './auth.policy.js';

import {
    getReauthenticationLockState,
} from './reauthentication.repository.js';

import {
    replaceSessionCsrfHash,
} from './csrf.repository.js';

/**
 * Recover CSRF credentials for an authenticated session.
 *
 * This operation deliberately supports restricted
 * authentication sessions because those sessions may
 * need CSRF protection to complete MFA, email
 * verification or a mandatory password change.
 *
 * It does not grant additional account permissions.
 */
export async function recoverSessionCsrfToken({
    auth,
    sessionToken,
}) {
    if (
        !auth ||
        !['admin', 'client'].includes(auth.actorType) ||
        !/^[1-9]\d*$/.test(String(auth.actorId)) ||
        !/^[1-9]\d*$/.test(String(auth.sessionId)) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash) ||
        typeof sessionToken !== 'string' ||
        !/^[A-Za-z0-9_-]{32,256}$/.test(sessionToken)
    ) {
        throw new AuthenticationError();
    }

    const sessionTokenHash = hashToken(
        sessionToken,
        config.security.sessionTokenPepper,
    );

    return withTransaction(async (connection) => {
        // Preserve account-first lock ordering.
        const account = await lockAccount(
            auth.actorType,
            auth.actorId,
            connection,
        );

        assertAccountAvailable(account);

        const lockState =
            await getReauthenticationLockState(
                auth.actorType,
                auth.actorId,
                connection,
            );

        if (
            !lockState ||
            (
                lockState.locked !== null &&
                Number(lockState.locked) !== 0
            )
        ) {
            throw new AuthenticationError();
        }

        const csrfToken = generateCsrfToken();

        const csrfTokenHash =
            hashCsrfToken(csrfToken);

        await replaceSessionCsrfHash(
            auth,
            sessionTokenHash,
            csrfTokenHash,
            connection,
        );

        // Return only the new CSRF credential.
        // The session token remains in its HttpOnly cookie.
        return {
            csrfToken,
        };
    });
}