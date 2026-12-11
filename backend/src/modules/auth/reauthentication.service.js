import { config } from '../../config/env.js';

import {
    withTransaction,
} from '../../database/index.js';

import {
    AuthenticationError,
    AuthorizationError,
    InvalidCredentialsError,
    RateLimitError,
} from '../../errors/index.js';

import {
    verifyPassword,
} from '../../utils/password.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    lockAccount,
    recordLoginAttempt,
} from './auth.repository.js';

import {
    assertAccountAvailable,
} from './auth.policy.js';

import {
    findMfaMethod,
} from './mfa.repository.js';

import {
    isMfaMandatory,
} from './mfa.policy.js';

import {
    lockReauthenticationSession,
    countReauthenticationFailures,
    getReauthenticationLockState,
} from './reauthentication.repository.js';

import {
    REAUTHENTICATION_POLICY,
    assertSensitiveOperation,
} from './reauthentication.policy.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

function assertIdentityContext(auth) {
    if (
        !auth ||
        !['admin', 'client'].includes(auth.actorType) ||
        !/^\d+$/.test(String(auth.actorId)) ||
        !/^\d+$/.test(String(auth.sessionId)) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }
}

function assertCredentialInput(password) {
    if (
        typeof password !== 'string' ||
        password.length === 0 ||
        Buffer.byteLength(password, 'utf8') > 1024
    ) {
        throw new InvalidCredentialsError();
    }
}

async function recordFailure(
    auth,
    account,
    requestId,
    connection,
) {
    await recordLoginAttempt(auth.actorType, {
        accountId: account.id,
        identifierHash: hashToken(
            `${auth.actorType}:${account.email}`,
            config.security.authCodePepper,
        ),
        outcome: 'failure',
        failureCode: 'INVALID_REAUTHENTICATION',
        requestId,
    }, connection);
}

export async function withSensitiveReauthentication(
    {
        auth,
        currentPassword,
        operation,
        requestId = null,
    },
    performOperation,
) {
    assertIdentityContext(auth);
    assertCredentialInput(currentPassword);
    assertSensitiveOperation(operation);

    if (typeof performOperation !== 'function') {
        throw new TypeError(
            'Sensitive operation callback required.',
        );
    }

    const result = await withTransaction(
        async (connection) => {
            // Preserve account-first locking order.
            const account = await lockAccount(
                auth.actorType,
                auth.actorId,
                connection,
            );

            assertAccountAvailable(account);

            const session =
                await lockReauthenticationSession(
                    auth,
                    connection,
                );

            if (!session) {
                throw new AuthenticationError();
            }

            const lockState =
                await getReauthenticationLockState(
                    auth.actorType,
                    auth.actorId,
                    connection,
                );

            if (Number(lockState?.locked ?? 0) === 1) {
                throw new InvalidCredentialsError();
            }

            const failures =
                await countReauthenticationFailures(
                    auth.actorType,
                    auth.actorId,
                    connection,
                );

            if (
                failures >=
                REAUTHENTICATION_POLICY.maximumAttempts
            ) {
                throw new RateLimitError(
                    REAUTHENTICATION_POLICY.attemptWindowSeconds,
                );
            }

            const method = await findMfaMethod(
                auth.actorType,
                auth.actorId,
                connection,
                { lock: true },
            );

            const mfaEnabled =
                Number(method?.is_enabled ?? 0) === 1;

            const mfaRequired =
                isMfaMandatory(
                    auth.actorType,
                    account,
                ) || mfaEnabled;

            if (
                mfaRequired &&
                session.mfa_verified_at === null
            ) {
                throw new AuthorizationError();
            }

            if (
                auth.actorType === 'client' &&
                config.auth.client.emailVerificationRequired &&
                account.email_verified_at === null
            ) {
                throw new AuthorizationError();
            }

            if (
                Number(account.must_change_password) === 1 &&
                operation !== 'change_password'
            ) {
                throw new AuthorizationError();
            }

            const valid =
                account.password_hash &&
                await verifyPassword(
                    account.password_hash,
                    currentPassword,
                );

            if (!valid) {
                await recordFailure(
                    auth,
                    account,
                    requestId,
                    connection,
                );

                // Commit the failed attempt before throwing
                // the public authentication error.
                return {
                    authenticated: false,
                };
            }

            const data = await performOperation({
                connection,
                account,
                session,
                method,
                mfaEnabled,
                mfaRequired,
                operation,
            });

            return {
                authenticated: true,
                data,
            };
        },
    );

    if (!result.authenticated) {
        // The failed-attempt transaction has committed.
        // Secondary recording must not roll it back.
        await recordAuthEvent(
            {
                actorType: auth.actorType,
                actorId: String(auth.actorId),
                requestId,
            },
            {
                operation:
                    AUTH_EVENT_OPERATION.REAUTHENTICATION_FAILED,
            },
        );

        throw new InvalidCredentialsError();
    }

    return result.data;
}