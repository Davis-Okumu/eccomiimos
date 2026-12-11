import { randomBytes } from 'node:crypto';

import argon2 from 'argon2';

import { config } from '../../config/env.js';

import {
    withTransaction,
    executeMutation,
    queryOne,
} from '../../database/index.js';

import {
    InvalidCredentialsError,
} from '../../errors/index.js';

import {
    verifyPassword,
} from '../../utils/password.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    getIdentityTables,
    findAccountByEmail,
    lockAccount,
    recordLoginAttempt,
} from './auth.repository.js';

import { AUTH_POLICY } from './auth.policy.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

let dummyHashPromise;

function getDummyPasswordHash() {
    dummyHashPromise ??= argon2.hash(
        randomBytes(32).toString('base64url'),
        {
            type: argon2.argon2id,
            memoryCost: config.password.argon2.memoryCost,
            timeCost: config.password.argon2.timeCost,
            parallelism: config.password.argon2.parallelism,
        },
    );

    return dummyHashPromise;
}

export async function verifyAccountCredentials({
    actorType,
    email,
    password,
    ipAddress = null,
    userAgent = null,
    requestId = null,
}) {
    const { accounts } = getIdentityTables(actorType);

    const normalizedEmail = email.trim().toLowerCase();

    const identifierHash = hashToken(
        `${actorType}:${normalizedEmail}`,
        config.security.authCodePepper,
    );

    const candidate = await findAccountByEmail(
        actorType,
        normalizedEmail,
    );

    if (!candidate) {
        await verifyPassword(
            await getDummyPasswordHash(),
            password,
        );

        await recordLoginAttempt(actorType, {
            identifierHash,
            ipAddress,
            userAgent,
            requestId,
            outcome: 'failure',
            failureCode: 'INVALID_CREDENTIALS',
        });

        await recordAuthEvent(
            {
                actorType: 'anonymous',
                requestId,
                ipAddress,
            },
            {
                operation:
                    AUTH_EVENT_OPERATION.LOGIN_FAILED,
            },
        );

        throw new InvalidCredentialsError();
    }

    const result = await withTransaction(
        async (connection) => {
            const account = await lockAccount(
                actorType,
                candidate.id,
                connection,
            );

            if (!account) {
                return {
                    credentialFailure: true,
                    accountId: null,
                    accountLocked: false,
                    attemptCount: undefined,
                };
            }

            const lockState = await queryOne(
                `SELECT
                    locked_until > UTC_TIMESTAMP(6) AS locked
                 FROM ${accounts}
                 WHERE id = ?`,
                [account.id],
                connection,
            );

            const locked = Boolean(
                Number(lockState?.locked ?? 0),
            );

            const passwordHash =
                account.password_hash ??
                await getDummyPasswordHash();

            const passwordValid = await verifyPassword(
                passwordHash,
                password,
            );

            const available =
                account.status === 'active' &&
                account.archived_at === null &&
                !locked;

            if (
                !available ||
                !passwordValid ||
                !account.password_hash
            ) {
                let accountLocked = false;
                let attemptCount;

                if (available && !passwordValid) {
                    const previousAttempts =
                        account.locked_until !== null
                            ? 0
                            : Number(account.failed_login_attempts);

                    const attempts = Math.min(
                        previousAttempts + 1,
                        AUTH_POLICY.maximumFailedAttempts,
                    );

                    const shouldLock =
                        attempts >= AUTH_POLICY.maximumFailedAttempts;

                    const failureUpdate =
                        await executeMutation(
                        `UPDATE ${accounts}
                         SET failed_login_attempts = ?,
                             locked_until = CASE
                                 WHEN ? = 1 THEN
                                     TIMESTAMPADD(
                                         SECOND,
                                         ?,
                                         UTC_TIMESTAMP(6)
                                     )
                                 ELSE NULL
                             END
                         WHERE id = ?`,
                        [
                            attempts,
                            Number(shouldLock),
                            AUTH_POLICY.accountLockSeconds,
                            account.id,
                        ],
                        connection,
                    );

                    if (failureUpdate.affectedRows !== 1) {
                        throw new Error(
                            'Credential failure update was not persisted.',
                        );
                    }

                    attemptCount = attempts;
                    accountLocked = shouldLock;
                }

                await recordLoginAttempt(actorType, {
                    accountId: account.id,
                    identifierHash,
                    ipAddress,
                    userAgent,
                    requestId,
                    outcome: available ? 'failure' : 'denied',
                    failureCode: 'INVALID_CREDENTIALS',
                }, connection);

                return {
                    credentialFailure: true,
                    accountId: String(account.id),
                    accountLocked,
                    attemptCount,
                };
            }

            return {
                accountId: String(account.id),
                publicId: account.public_id,
                actorType,
                passwordHash: account.password_hash,
                identifierHash,
            };
        },
    );

    if (result?.credentialFailure) {
        const identity = result.accountId === null
            ? {
                actorType: 'anonymous',
                requestId,
                ipAddress,
            }
            : {
                actorType,
                actorId: result.accountId,
                requestId,
                ipAddress,
            };

        // The original failure record and account lock
        // have committed before security-event delivery.
        const recordings = [
            recordAuthEvent(
                identity,
                {
                    operation:
                        AUTH_EVENT_OPERATION.LOGIN_FAILED,
                    attemptCount: result.attemptCount,
                },
            ),
        ];

        if (result.accountLocked) {
            recordings.push(
                recordAuthEvent(
                    identity,
                    {
                        operation:
                            AUTH_EVENT_OPERATION.ACCOUNT_LOCKED,
                        attemptCount: result.attemptCount,
                    },
                ),
            );
        }

        const outcomes =
            await Promise.allSettled(recordings);

        const recordingFailure = outcomes.find(
            (outcome) => outcome.status === 'rejected',
        );

        if (recordingFailure) {
            throw recordingFailure.reason;
        }

        throw new InvalidCredentialsError();
    }

    if (!result) {
        throw new InvalidCredentialsError();
    }

    // Internal credential proof only.
    // Never serialize this object in an HTTP response.
    return Object.freeze(result);
}