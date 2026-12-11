import { randomUUID } from 'node:crypto';

import { config } from '../../config/env.js';

import {
    withTransaction,
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    InvalidCredentialsError,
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
    lockAccount,
    recordLoginAttempt,
} from './auth.repository.js';

import {
    getAuthPolicy,
    assertAccountAvailable,
} from './auth.policy.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

export async function issueAccountSession(
    proof,
    {
        ipAddress = null,
        userAgent = null,
        requestId = null,
    } = {},
) {
    const actorType = proof.actorType;
    const policy = getAuthPolicy(actorType);

    const {
        accounts,
        prefix,
        owner,
    } = getIdentityTables(actorType);

    const token = generateSessionToken();
    const csrfToken = generateCsrfToken();
    const publicId = randomUUID();

    const tokenHash = hashToken(
        token,
        config.security.sessionTokenPepper,
    );

    const csrfTokenHash = hashCsrfToken(csrfToken);

    const result = await withTransaction(
        async (connection) => {
            const account = await lockAccount(
                actorType,
                proof.accountId,
                connection,
            );

            assertAccountAvailable(account);

            if (
                account.password_hash !== proof.passwordHash
            ) {
                throw new InvalidCredentialsError();
            }

            const lockState = await queryOne(
                `SELECT
                    locked_until > UTC_TIMESTAMP(6) AS locked
                 FROM ${accounts}
                 WHERE id = ?`,
                [account.id],
                connection,
            );

            if (Number(lockState?.locked ?? 0) === 1) {
                throw new InvalidCredentialsError();
            }

            const mfaRequired =
                Boolean(account.mfa_required) ||
                (
                    actorType === 'admin' &&
                    config.auth.admin.mfaRequired
                );

            const mfaMethod = await queryOne(
                `SELECT is_enabled
                 FROM ${prefix}_mfa_methods
                 WHERE ${owner} = ?
                   AND method_type = 'totp'`,
                [account.id],
                connection,
            );

            const mfaEnabled = Boolean(
                Number(mfaMethod?.is_enabled ?? 0),
            );

            const emailVerificationRequired =
                actorType === 'client' &&
                config.auth.client.emailVerificationRequired &&
                account.email_verified_at === null;

            const activeSessions = await queryRows(
                `SELECT id
                 FROM ${prefix}_sessions
                 WHERE ${owner} = ?
                   AND revoked_at IS NULL
                   AND expires_at > UTC_TIMESTAMP(6)
                   AND last_activity_at >
                       TIMESTAMPADD(
                           SECOND,
                           -?,
                           UTC_TIMESTAMP(6)
                       )
                 ORDER BY last_activity_at ASC, id ASC
                 FOR UPDATE`,
                [account.id, policy.idleSeconds],
                connection,
            );

            const excess = Math.max(
                0,
                activeSessions.length -
                    policy.maxSessions + 1,
            );

            for (const session of activeSessions.slice(0, excess)) {
                await executeMutation(
                    `UPDATE ${prefix}_sessions
                     SET revoked_at = UTC_TIMESTAMP(6),
                         revocation_reason = 'session_limit'
                     WHERE id = ?
                       AND revoked_at IS NULL`,
                    [session.id],
                    connection,
                );
            }

            await executeMutation(
                `INSERT INTO ${prefix}_sessions (
                    public_id,
                    ${owner},
                    token_hash,
                    csrf_token_hash,
                    ip_address,
                    user_agent,
                    expires_at
                 ) VALUES (
                    ?, ?, ?, ?,
                    INET6_ATON(?),
                    ?,
                    TIMESTAMPADD(
                        SECOND,
                        ?,
                        UTC_TIMESTAMP(6)
                    )
                 )`,
                [
                    publicId,
                    account.id,
                    tokenHash,
                    csrfTokenHash,
                    ipAddress,
                    userAgent?.slice(0, 512) ?? null,
                    policy.ttlSeconds,
                ],
                connection,
            );

            await executeMutation(
                `UPDATE ${accounts}
                 SET failed_login_attempts = 0,
                     locked_until = NULL
                 WHERE id = ?`,
                [account.id],
                connection,
            );

            const restricted =
                mfaRequired ||
                mfaEnabled ||
                emailVerificationRequired ||
                Boolean(account.must_change_password);

            await recordLoginAttempt(actorType, {
                accountId: account.id,
                identifierHash: proof.identifierHash,
                ipAddress,
                userAgent,
                requestId,
                outcome: mfaRequired || mfaEnabled
                    ? 'mfa_required'
                    : restricted
                        ? 'denied'
                        : 'success',
                failureCode: restricted
                    ? 'ADDITIONAL_VERIFICATION_REQUIRED'
                    : null,
            }, connection);

            if (!restricted) {
                await executeMutation(
                    `UPDATE ${accounts}
                     SET last_login_at = UTC_TIMESTAMP(6),
                         last_login_ip = INET6_ATON(?)
                     WHERE id = ?`,
                    [ipAddress, account.id],
                    connection,
                );
            }

            // Session issuance does not necessarily mean that
            // all authentication requirements have been satisfied.
            //
            // Record completed authentication only for an
            // unrestricted session, using the existing transaction.
            if (!restricted) {
                await recordAuthEvent(
                    {
                        actorType,
                        actorId: String(account.id),
                        requestId,
                        ipAddress,
                    },
                    {
                        operation:
                            AUTH_EVENT_OPERATION.LOGIN_COMPLETED,
                        resourceType: 'auth',
                        resourceId: publicId,
                        authenticationCompleted: !restricted,
                    },
                    connection,
                );
            }

            return {
                account: {
                    publicId: account.public_id,
                    firstName: account.first_name,
                    lastName: account.last_name,
                    email: account.email,
                },
                sessionPublicId: publicId,
                mfaRequired: mfaRequired || mfaEnabled,
                mfaEnrollmentRequired:
                    mfaRequired && !mfaEnabled,
                emailVerificationRequired,
                passwordChangeRequired:
                    Boolean(account.must_change_password),
                fullyAuthenticated: !restricted,
            };
        },
    );

    return {
        ...result,
        token,
        csrfToken,
    };
}