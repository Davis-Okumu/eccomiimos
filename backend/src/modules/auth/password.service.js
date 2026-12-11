import {
    withSensitiveReauthentication,
} from './reauthentication.service.js';

import {
    SENSITIVE_AUTH_OPERATIONS,
} from './reauthentication.policy.js';

import {
    verifyFreshMfaProof,
} from './mfa-proof.service.js';

import {
    recordLoginAttempt,
} from './auth.repository.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    invalidatePasswordResetTokens,
    invalidateAccountAuthenticationCodes,
} from './password-reset.repository.js';

import {
    cancelPendingAuthDeliveries,
} from './auth-delivery.repository.js';

import {
    AUTH_DELIVERY_TYPES,
} from './auth-delivery.constants.js';

import {
    queuePasswordChangedNotification,
} from './auth-delivery.service.js';

import {
    ConflictError,
    ServiceUnavailableError,
} from '../../errors/index.js';

import argon2 from 'argon2';

import { config } from '../../config/env.js';

import {
    InvalidCredentialsError,
    ValidationError,
} from '../../errors/index.js';

import {
    executeMutation,
} from '../../database/index.js';

import {
    verifyPassword,
} from '../../utils/password.utils.js';

import {
    getIdentityTables,
    listPasswordHistory,
    recordPasswordHistory,
} from './auth.repository.js';

import {
    revokeAllAccountSessions,
} from './session.repository.js';

import {
    assertPasswordPolicy,
} from './auth.policy.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

export async function createPasswordHash(password) {
    assertPasswordPolicy(password);

    return argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: config.password.argon2.memoryCost,
        timeCost: config.password.argon2.timeCost,
        parallelism: config.password.argon2.parallelism,
        hashLength: 32,
    });
}

export async function assertPasswordNotReused(
    actorType,
    account,
    password,
    connection,
) {
    const history = await listPasswordHistory(
        actorType,
        account.id,
        connection,
    );

    const hashes = [
        account.password_hash,
        ...history.map((entry) => entry.password_hash),
    ].filter(Boolean);

    for (const hash of hashes) {
        if (await verifyPassword(hash, password)) {
            throw new ValidationError([
                {
                    field: 'newPassword',
                    code: 'PASSWORD_REUSED',
                },
            ]);
        }
    }
}


/**
 * Change an authenticated account password.
 *
 * Account ownership, session validity, account
 * availability and current password verification
 * are enforced by sensitive reauthentication.
 *
 * A fresh authenticator code is required whenever
 * MFA is enabled or mandatory.
 */
export async function changeAccountPassword({
    auth,
    currentPassword,
    newPassword,
    code = null,
    requestId = null,
}) {
    assertPasswordPolicy(newPassword);

    const result = await withSensitiveReauthentication(
        {
            auth,
            currentPassword,
            requestId,
            operation:
                SENSITIVE_AUTH_OPERATIONS.CHANGE_PASSWORD,
        },
        async ({
            connection,
            account,
            method,
            mfaEnabled,
            mfaRequired,
        }) => {
            if (mfaEnabled || mfaRequired) {
                const proofAccepted =
                    await verifyFreshMfaProof({
                        auth,
                        method,
                        code,
                        connection,
                    });

                if (!proofAccepted) {
                    await recordLoginAttempt(
                        auth.actorType,
                        {
                            accountId: account.id,
                            identifierHash: hashToken(
                                `${auth.actorType}:${account.email}`,
                                config.security.authCodePepper,
                            ),
                            outcome: 'failure',
                            failureCode:
                                'INVALID_REAUTHENTICATION',
                            requestId,
                        },
                        connection,
                    );

                    // Return instead of throwing so the
                    // failed proof attempt is committed.
                    return {
                        proofAccepted: false,
                    };
                }
            }

            await assertPasswordNotReused(
                auth.actorType,
                account,
                newPassword,
                connection,
            );

            const passwordHash =
                await createPasswordHash(newPassword);

            const tables =
                getIdentityTables(auth.actorType);

            await recordPasswordHistory(
                auth.actorType,
                account.id,
                account.password_hash,
                connection,
            );

            const updated = await executeMutation(
                `
                    UPDATE ${tables.accounts}
                    SET
                        password_hash = ?,
                        password_changed_at =
                            UTC_TIMESTAMP(6),
                        must_change_password = 0,
                        failed_login_attempts = 0,
                        locked_until = NULL,
                        row_version = row_version + 1,
                        updated_at = UTC_TIMESTAMP(6)
                    WHERE id = ?
                      AND row_version = ?
                      AND status = 'active'
                      AND archived_at IS NULL
                      AND (
                          locked_until IS NULL
                          OR locked_until <= UTC_TIMESTAMP(6)
                      )
                `,
                [
                    passwordHash,
                    account.id,
                    account.row_version,
                ],
                connection,
            );

            if (updated.affectedRows !== 1) {
                throw new ConflictError(
                    'The account could not be updated.',
                );
            }

            await invalidatePasswordResetTokens(
                auth.actorType,
                account.id,
                connection,
            );

            await invalidateAccountAuthenticationCodes(
                auth.actorType,
                account.id,
                connection,
            );

            for (const messageType of [
                AUTH_DELIVERY_TYPES.PASSWORD_RESET,
                AUTH_DELIVERY_TYPES.EMAIL_VERIFICATION,
            ]) {
                await cancelPendingAuthDeliveries({
                    actorType: auth.actorType,
                    accountId: account.id,
                    messageType,
                }, connection);
            }

            await revokeAllAccountSessions(
                auth.actorType,
                account.id,
                connection,
            );

            if (
                config.email.enabled &&
                account.email_verified_at !== null
            ) {
                const notification =
                    await queuePasswordChangedNotification({
                        actorType: auth.actorType,
                        accountId: account.id,
                        firstName: account.first_name,
                        recipient: account.email,
                    }, connection);

                if (!notification.queued) {
                    throw new ServiceUnavailableError(
                        'Password change could not be completed.',
                    );
                }
            }

            await recordAuthEvent(
                {
                    actorType: auth.actorType,
                    actorId: auth.actorId,
                    requestId,
                },
                {
                    operation:
                        AUTH_EVENT_OPERATION.PASSWORD_CHANGED,
                    resourceType: 'auth',
                    resourceId: account.public_id,
                },
                connection,
            );

            return {
                proofAccepted: true,
                passwordChanged: true,
                reauthenticationRequired: true,
            };
        },
    );

    if (!result.proofAccepted) {
        throw new InvalidCredentialsError();
    }

    return {
        passwordChanged: true,
        reauthenticationRequired: true,
    };
}
