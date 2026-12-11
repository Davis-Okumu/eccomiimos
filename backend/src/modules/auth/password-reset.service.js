import { randomInt, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

import {
    createComponentLogger,
} from '../../utils/logger.utils.js';

import { config } from '../../config/env.js';

import {
    withTransaction,
} from '../../database/index.js';

import {
    InvalidTokenError,
    ServiceUnavailableError,
} from '../../errors/index.js';

import {
    normalizeEmail,
    isValidEmail,
} from '../../utils/email.utils.js';

import {
    findAccountByEmail,
    lockAccount,
    recordPasswordHistory,
} from './auth.repository.js';

import {
    assertPasswordPolicy,
} from './auth.policy.js';

import {
    createPasswordHash,
    assertPasswordNotReused,
} from './password.service.js';

import {
    PASSWORD_RESET_REQUEST_RESPONSE,
    assertPasswordResetActorType,
    getPasswordResetPolicy,
    isPasswordResetToken,
    createPasswordResetToken,
    hashPasswordResetToken,
    verifyPasswordResetToken,
    isPasswordResetEligible,
} from './password-reset.policy.js';

import {
    getPasswordResetRequestStatistics,
    invalidatePasswordResetTokens,
    insertPasswordResetToken,
    findPasswordResetOwner,
    lockPasswordResetToken,
    consumePasswordResetToken,
    updateRecoveredAccountPassword,
    invalidateAccountAuthenticationCodes,
} from './password-reset.repository.js';

import {
    queuePasswordResetEmail,
    queuePasswordChangedNotification,
} from './auth-delivery.service.js';

import {
    cancelPendingAuthDeliveries,
} from './auth-delivery.repository.js';

import {
    AUTH_DELIVERY_TYPES,
} from './auth-delivery.constants.js';

import {
    revokeAllAccountSessions,
} from './session.repository.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

/**
 * Return a fresh generic response.
 *
 * Account existence, eligibility, request limits
 * and delivery state must not be disclosed.
 */
function acceptedResponse() {
    return {
        ...PASSWORD_RESET_REQUEST_RESPONSE,
    };
}

/**
 * Check whether the locked account is still
 * eligible and matches the original identifier.
 */
function matchesEligibleAccount(
    account,
    normalizedEmail,
) {
    return (
        isPasswordResetEligible(account) &&
        normalizeEmail(account.email) ===
            normalizedEmail
    );
}

/**
 * Determine whether another recovery request
 * may be issued for the account.
 *
 * The account row must already be locked.
 */
async function mayRequestRecovery(
    actorType,
    accountId,
    policy,
    connection,
) {
    const statistics =
        await getPasswordResetRequestStatistics(
            actorType,
            accountId,
            connection,
        );

    if (!statistics) {
        throw new ServiceUnavailableError(
            'Password recovery statistics are unavailable.',
        );
    }

    const requestCount =
        Number(statistics.request_count);

    const cooldownActive =
        Number(statistics.cooldown_active);

    if (
        !Number.isSafeInteger(requestCount) ||
        requestCount < 0 ||
        ![0, 1].includes(cooldownActive)
    ) {
        throw new ServiceUnavailableError(
            'Password recovery statistics are invalid.',
        );
    }

    return Object.freeze({
        allowed:
            requestCount <
                policy.maximumRequestsPerWindow &&
            cooldownActive === 0,
        requestLimitReached:
            requestCount >=
                policy.maximumRequestsPerWindow,
        requestCount,
    });
}

/**
 * Record an unauthenticated recovery event.
 *
 * The account is the target of the operation,
 * not an authenticated actor.
 *
 * Never include passwords, tokens, token hashes,
 * email addresses or rendered email content.
 */
async function recordRecoveryAudit({
    account,
    action,
    reasonCode,
    requestId,
    ipAddress = null,
    connection,
}) {
    await recordAuditEvent({
        auth: {
            actorType: 'anonymous',
        },
        action,
        resourceType: 'auth',
        resourceId: account.public_id,
        outcome: 'success',
        severity: 'info',
        requestId,
        ipAddress,
        metadata: {
            reasonCode,
        },
    }, connection);
}

/**
 * Request password recovery.
 *
 * Supports administrator and customer accounts.
 *
 * A reset token and its encrypted delivery
 * message are committed in one transaction.
 */
async function processPasswordResetRequest({
    actorType,
    email,
    ipAddress = null,
    requestId = null,
}) {
    assertPasswordResetActorType(actorType);

    const policy =
        getPasswordResetPolicy(actorType);

    if (
        typeof email !== 'string' ||
        email.length > 254
    ) {
        return acceptedResponse();
    }

    const normalizedEmail =
        normalizeEmail(email);

    if (!isValidEmail(normalizedEmail)) {
        return acceptedResponse();
    }

    // Apply delivery availability uniformly,
    // before performing account-specific work.
    if (!config.email.enabled) {
        return acceptedResponse();
    }

    const candidate = await findAccountByEmail(
        actorType,
        normalizedEmail,
    );

    if (!candidate) {
        return acceptedResponse();
    }

    await withTransaction(
        async (connection) => {
            const account = await lockAccount(
                actorType,
                candidate.id,
                connection,
            );

            if (
                !matchesEligibleAccount(
                    account,
                    normalizedEmail,
                )
            ) {
                return;
            }

            const recoveryDecision =
                await mayRequestRecovery(
                    actorType,
                    account.id,
                    policy,
                    connection,
                );

            // Account-specific throttling must
            // not change the public response.
            if (!recoveryDecision.allowed) {
                if (recoveryDecision.requestLimitReached) {
                    await recordAuthEvent(
                        {
                            actorType: 'anonymous',
                            requestId,
                            ipAddress,
                        },
                        {
                            operation:
                                AUTH_EVENT_OPERATION.PASSWORD_RESET_ABUSE,
                            attemptCount:
                                recoveryDecision.requestCount,
                        },
                        connection,
                    );
                }

                return;
            }

            const resetId = randomUUID();

            const token =
                createPasswordResetToken();

            const tokenHash =
                hashPasswordResetToken(
                    actorType,
                    token,
                );

            // Invalidate all previous unused
            // tokens while holding the account lock.
            await invalidatePasswordResetTokens(
                actorType,
                account.id,
                connection,
            );

            const inserted =
                await insertPasswordResetToken(
                    actorType,
                    {
                        publicId: resetId,
                        accountId: account.id,
                        tokenHash,
                        requestedIp: ipAddress,
                    },
                    connection,
                );

            if (inserted.affectedRows !== 1) {
                throw new ServiceUnavailableError(
                    'Password recovery is unavailable.',
                );
            }

            // Use the authoritative account
            // recipient, not the request body.
            const delivery =
                await queuePasswordResetEmail({
                    actorType,
                    accountId: account.id,
                    firstName: account.first_name,
                    recipient: account.email,
                    resetId,
                    token,
                    ttlSeconds: policy.ttlSeconds,
                }, connection);

            if (!delivery.queued) {
                throw new ServiceUnavailableError(
                    'Password recovery is unavailable.',
                );
            }

            await recordRecoveryAudit({
                account,
                action: 'update',
                reasonCode:
                    'PASSWORD_RESET_REQUESTED',
                requestId,
                ipAddress,
                connection,
            });
        },
    );

    // Never return the token, token hash,
    // reset record ID or email delivery ID.
    return acceptedResponse();
}

/**
 * Resending follows the same eligibility,
 * throttling and invalidation rules.
 */

/**
 * Response timing mitigation for unauthenticated
 * password recovery requests.
 *
 * This is not a substitute for endpoint rate limiting
 * or a fully asynchronous recovery architecture.
 */
const RECOVERY_RESPONSE_POLICY = Object.freeze({
    minimumDurationMs: 500,
    maximumJitterMs: 250,
});

const recoveryLogger =
    createComponentLogger('password-recovery');

/**
 * Apply a common minimum response duration.
 *
 * Requests that exceed the selected duration are
 * not delayed further.
 */
async function completeRecoveryResponse(
    startedAt,
    targetDurationMs,
) {
    const elapsedMs =
        performance.now() - startedAt;

    const remainingMs =
        Math.max(
            0,
            Math.ceil(targetDurationMs - elapsedMs),
        );

    if (remainingMs > 0) {
        await sleep(remainingMs);
    }
}

/**
 * Record an operational failure without logging
 * account identifiers, tokens, passwords, email
 * addresses or raw exception messages.
 */
function reportRecoveryRequestFailure(actorType) {
    recoveryLogger.error(
        {
            event: 'password_recovery_request_failed',
            actorType,
        },
        'Password recovery request processing failed.',
    );
}

/**
 * Public password recovery entry point.
 *
 * Administrator and customer requests share the
 * same response policy.
 *
 * Account-specific failures are not exposed to
 * unauthenticated requesters.
 */
export async function requestPasswordReset({
    actorType,
    email,
    ipAddress = null,
    requestId = null,
}) {
    assertPasswordResetActorType(actorType);

    // Validate global recovery configuration before
    // entering account-specific request processing.
    getPasswordResetPolicy(actorType);

    const startedAt = performance.now();

    const targetDurationMs =
        RECOVERY_RESPONSE_POLICY.minimumDurationMs +
        randomInt(
            0,
            RECOVERY_RESPONSE_POLICY.maximumJitterMs + 1,
        );

    try {
        await processPasswordResetRequest({
            actorType,
            email,
            ipAddress,
            requestId,
        });
    } catch {
        // Transaction failures remain rolled back
        // by the existing transaction infrastructure.
        //
        // Logging is deliberately restricted to a
        // fixed event and the validated actor type.
        reportRecoveryRequestFailure(actorType);
    } finally {
        await completeRecoveryResponse(
            startedAt,
            targetDurationMs,
        );
    }

    return acceptedResponse();
}

export function resendPasswordReset(input) {
    return requestPasswordReset(input);
}

/**
 * Revalidate a locked password reset record.
 */
function isUsableResetRecord({
    actorType,
    accountId,
    record,
    token,
}) {
    return Boolean(
        record &&
        String(record.account_id) ===
            String(accountId) &&
        record.consumed_at === null &&
        record.invalidated_at === null &&
        Number(record.is_unexpired) === 1 &&
        verifyPasswordResetToken(
            actorType,
            token,
            record.token_hash,
        ),
    );
}

/**
 * Cancel all outstanding credential emails.
 *
 * The underlying repository also removes
 * encrypted payloads from cancelled messages.
 */
async function cancelRecoveryCredentials(
    actorType,
    accountId,
    connection,
) {
    for (const messageType of [
        AUTH_DELIVERY_TYPES.PASSWORD_RESET,
        AUTH_DELIVERY_TYPES.EMAIL_VERIFICATION,
    ]) {
        await cancelPendingAuthDeliveries({
            actorType,
            accountId,
            messageType,
        }, connection);
    }
}

/**
 * Complete password recovery.
 *
 * Lock ordering:
 *
 * 1. Identify the token owner without locking.
 * 2. Lock the account row.
 * 3. Lock and revalidate the reset token.
 *
 * All credential changes are transactional.
 */
export async function confirmPasswordReset({
    actorType,
    token,
    newPassword,
    ipAddress = null,
    requestId = null,
}) {
    assertPasswordResetActorType(actorType);

    if (!isPasswordResetToken(token)) {
        throw new InvalidTokenError();
    }

    assertPasswordPolicy(newPassword);

    const tokenHash =
        hashPasswordResetToken(
            actorType,
            token,
        );

    // This lookup only identifies the owner.
    // It does not authorize a password change.
    const owner = await findPasswordResetOwner(
        actorType,
        tokenHash,
    );

    if (!owner) {
        throw new InvalidTokenError();
    }

    const result = await withTransaction(
        async (connection) => {
            const account = await lockAccount(
                actorType,
                owner.account_id,
                connection,
            );

            if (!isPasswordResetEligible(account)) {
                throw new InvalidTokenError();
            }

            const resetRecord =
                await lockPasswordResetToken(
                    actorType,
                    account.id,
                    tokenHash,
                    connection,
                );

            if (
                !isUsableResetRecord({
                    actorType,
                    accountId: account.id,
                    record: resetRecord,
                    token,
                })
            ) {
                throw new InvalidTokenError();
            }

            // Reject the current password and
            // previously used passwords.
            await assertPasswordNotReused(
                actorType,
                account,
                newPassword,
                connection,
            );

            const passwordHash =
                await createPasswordHash(
                    newPassword,
                );

            // Consume the reset token only after
            // successful password validation.
            const consumed =
                await consumePasswordResetToken(
                    actorType,
                    account.id,
                    resetRecord.public_id,
                    tokenHash,
                    connection,
                );

            if (consumed.affectedRows !== 1) {
                throw new InvalidTokenError();
            }

            await recordPasswordHistory(
                actorType,
                account.id,
                account.password_hash,
                connection,
            );

            const updated =
                await updateRecoveredAccountPassword(
                    actorType,
                    {
                        accountId: account.id,
                        accountVersion:
                            account.row_version,
                        passwordHash,
                    },
                    connection,
                );

            if (updated.affectedRows !== 1) {
                throw new InvalidTokenError();
            }

            // Invalidate every other outstanding
            // password reset token.
            await invalidatePasswordResetTokens(
                actorType,
                account.id,
                connection,
            );

            // Invalidate outstanding authentication
            // codes without disabling MFA.
            await invalidateAccountAuthenticationCodes(
                actorType,
                account.id,
                connection,
            );

            await cancelRecoveryCredentials(
                actorType,
                account.id,
                connection,
            );

            // Revoke all existing sessions,
            // including sessions on other devices.
            await revokeAllAccountSessions(
                actorType,
                account.id,
                connection,
            );

            // Recovery must not create a new
            // authenticated session or bypass MFA.
            //
            // If email delivery is enabled, queue
            // the security notification atomically.
            if (config.email.enabled) {
                const notification =
                    await queuePasswordChangedNotification({
                        actorType,
                        accountId: account.id,
                        firstName: account.first_name,
                        recipient: account.email,
                    }, connection);

                if (!notification.queued) {
                    throw new ServiceUnavailableError(
                        'Password recovery could not be completed.',
                    );
                }
            }

            await recordAuthEvent(
                {
                    actorType: 'anonymous',
                    requestId,
                    ipAddress,
                },
                {
                    operation:
                        AUTH_EVENT_OPERATION.PASSWORD_RESET_COMPLETED,
                    resourceType: 'auth',
                    resourceId: account.public_id,
                },
                connection,
            );

            return {
                passwordReset: true,
                reauthenticationRequired: true,
            };
        },
    );

    return result;
}
