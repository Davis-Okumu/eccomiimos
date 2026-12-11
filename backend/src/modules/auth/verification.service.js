import { randomUUID } from 'node:crypto';

import { config } from '../../config/env.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

import {
    withTransaction,
} from '../../database/index.js';

import {
    AuthenticationError,
    InvalidTokenError,
    ConflictError,
    RateLimitError,
    ServiceUnavailableError,
} from '../../errors/index.js';

import {
    normalizeEmail,
    maskEmail,
} from '../../utils/email.utils.js';

import {
    constantTimeEqual,
} from '../../utils/crypto.utils.js';

import {
    lockAccount,
} from './auth.repository.js';

import {
    assertAccountAvailable,
} from './auth.policy.js';

import {
    lockReauthenticationSession,
    getReauthenticationLockState,
} from './reauthentication.repository.js';

import {
    findMfaMethod,
    revokeOtherMfaSessions,
} from './mfa.repository.js';

import {
    isMfaMandatory,
} from './mfa.policy.js';

import {
    getEmailVerificationPolicy,
    createEmailVerificationCode,
    hashEmailVerificationCode,
    verifyEmailVerificationCode,
} from './verification.policy.js';

import {
    getVerificationRequestStatistics,
    invalidateEmailVerificationCodes,
    insertEmailVerificationChallenge,
    lockEmailVerificationChallenge,
    recordVerificationFailure,
    consumeEmailVerificationChallenge,
    markAccountEmailVerified,
} from './verification.repository.js';

import {
    queueEmailVerification,
} from './auth-delivery.service.js';

import {
    cancelPendingAuthDeliveries,
} from './auth-delivery.repository.js';

import {
    AUTH_DELIVERY_TYPES,
    AUTH_DELIVERY_POLICY,
} from './auth-delivery.constants.js';

import {
    rotateAuthenticatedSession,
} from './session-rotation.service.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

function assertVerificationContext(auth) {
    if (
        !auth ||
        !['admin', 'client'].includes(auth.actorType) ||
        !/^[1-9]\d*$/.test(String(auth.actorId)) ||
        !/^[1-9]\d*$/.test(String(auth.sessionId)) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }
}

function assertVerificationInput(challengeId, code) {
    if (
        typeof challengeId !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
            .test(challengeId) ||
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code)
    ) {
        throw new InvalidTokenError();
    }
}

async function lockVerificationIdentity(
    auth,
    connection,
) {
    assertVerificationContext(auth);

    const account = await lockAccount(
        auth.actorType,
        auth.actorId,
        connection,
    );

    if (!account) {
        throw new AuthenticationError();
    }

    assertAccountAvailable(account);

    const lockState =
        await getReauthenticationLockState(
            auth.actorType,
            auth.actorId,
            connection,
        );

    if (
        !lockState ||
        Number(lockState.locked) === 1
    ) {
        throw new AuthenticationError();
    }

    const session =
        await lockReauthenticationSession(
            auth,
            connection,
        );

    if (!session) {
        throw new AuthenticationError();
    }

    return {
        account,
        session,
    };
}

function assertEmailNotVerified(account) {
    if (account.email_verified_at !== null) {
        throw new ConflictError(
            'Email address is already verified.',
        );
    }
}

function assertDeliveryAvailable(policy) {
    if (
        !config.email.enabled ||
        !Number.isSafeInteger(policy.ttlSeconds) ||
        policy.ttlSeconds < 1 ||
        policy.ttlSeconds >
            AUTH_DELIVERY_POLICY.maximumLifetimeSeconds
    ) {
        throw new ServiceUnavailableError(
            'Email verification is currently unavailable.',
        );
    }
}

async function assertRequestFrequency(
    auth,
    policy,
    connection,
) {
    const statistics =
        await getVerificationRequestStatistics(
            auth.actorType,
            auth.actorId,
            connection,
        );

    if (
        Number(statistics?.request_count ?? 0) >=
        policy.maximumRequestsPerWindow
    ) {
        throw new RateLimitError(
            policy.requestWindowSeconds,
        );
    }

    if (
        Number(statistics?.cooldown_active ?? 0) === 1
    ) {
        throw new RateLimitError(
            policy.resendCooldownSeconds,
        );
    }
}

function isUsableChallenge(
    challenge,
    destination,
) {
    return Boolean(
        challenge &&
        challenge.consumed_at === null &&
        challenge.invalidated_at === null &&
        Number(challenge.is_unexpired) === 1 &&
        Number(challenge.attempt_count) <
            Number(challenge.max_attempts) &&
        typeof challenge.destination === 'string' &&
        constantTimeEqual(
            challenge.destination,
            destination,
        ),
    );
}

async function recordVerificationAudit({
    auth,
    requestId,
    reasonCode,
    outcome = 'success',
    connection,
}) {
    await recordAuditEvent({
        auth,
        action: 'update',
        resourceType: 'auth',
        resourceId: auth.actorPublicId ?? null,
        outcome,
        severity:
            outcome === 'success'
                ? 'info'
                : 'warning',
        requestId,
        metadata: {
            reasonCode,
        },
    }, connection);
}

export async function requestEmailVerification({
    auth,
    requestId = null,
}) {
    assertVerificationContext(auth);

    const policy = getEmailVerificationPolicy(
        auth.actorType,
    );

    assertDeliveryAvailable(policy);

    return withTransaction(
        async (connection) => {
            const { account } =
                await lockVerificationIdentity(
                    auth,
                    connection,
                );

            assertEmailNotVerified(account);

            await assertRequestFrequency(
                auth,
                policy,
                connection,
            );

            // The destination always comes from
            // the locked account, never the request body.

            const destination = normalizeEmail(
                account.email,
            );

            const challengeId = randomUUID();

            const code =
                createEmailVerificationCode();

            const codeHash =
                hashEmailVerificationCode({
                    actorType: auth.actorType,
                    accountId: auth.actorId,
                    challengeId,
                    destination,
                    code,
                });

            await invalidateEmailVerificationCodes(
                auth.actorType,
                auth.actorId,
                connection,
            );

            const inserted =
                await insertEmailVerificationChallenge(
                    auth.actorType,
                    {
                        challengeId,
                        accountId: auth.actorId,
                        codeHash,
                        destination,
                        maximumAttempts:
                            policy.maximumAttempts,
                        ttlSeconds:
                            policy.ttlSeconds,
                    },
                    connection,
                );

            if (inserted.affectedRows !== 1) {
                throw new ServiceUnavailableError(
                    'Verification challenge could not be created.',
                );
            }

            const delivery =
                await queueEmailVerification({
                    actorType: auth.actorType,
                    accountId: auth.actorId,
                    firstName: account.first_name,
                    recipient: destination,
                    challengeId,
                    code,
                    ttlSeconds: policy.ttlSeconds,
                }, connection);

            if (!delivery.queued) {
                throw new ServiceUnavailableError(
                    'Verification email could not be queued.',
                );
            }

            await recordVerificationAudit({
                auth,
                requestId,
                reasonCode:
                    'EMAIL_VERIFICATION_REQUESTED',
                connection,
            });

            // The verification code and its hash
            // must never be returned to the caller.

            return {
                challengeId,
                queued: true,
                destination: maskEmail(destination),
                expiresIn: policy.ttlSeconds,
                resendAfter:
                    policy.resendCooldownSeconds,
            };
        },
    );
}

export function resendEmailVerification({
    auth,
    requestId = null,
}) {
    // Resending uses the same account lock,
    // request limits and challenge invalidation.

    return requestEmailVerification({
        auth,
        requestId,
    });
}

export async function confirmEmailVerification({
    auth,
    challengeId,
    code,
    requestId = null,
}) {
    assertVerificationContext(auth);

    assertVerificationInput(
        challengeId,
        code,
    );

    const result = await withTransaction(
        async (connection) => {
            const {
                account,
                session,
            } = await lockVerificationIdentity(
                auth,
                connection,
            );

            assertEmailNotVerified(account);

            const destination = normalizeEmail(
                account.email,
            );

            const challenge =
                await lockEmailVerificationChallenge(
                    auth.actorType,
                    auth.actorId,
                    challengeId,
                    connection,
                );

            if (
                !isUsableChallenge(
                    challenge,
                    destination,
                )
            ) {
                await recordVerificationAudit({
                    auth,
                    requestId,
                    reasonCode:
                        'EMAIL_VERIFICATION_REJECTED',
                    outcome: 'failure',
                    connection,
                });

                return {
                    verified: false,
                };
            }

            const valid =
                verifyEmailVerificationCode({
                    actorType: auth.actorType,
                    accountId: auth.actorId,
                    challengeId:
                        challenge.public_id,
                    destination,
                    code,
                    expectedHash:
                        challenge.code_hash,
                });

            if (!valid) {
                const failure =
                    await recordVerificationFailure(
                        auth.actorType,
                        auth.actorId,
                        challenge.public_id,
                        connection,
                    );

                if (failure.affectedRows !== 1) {
                    return {
                        verified: false,
                    };
                }

                // Commit the failed attempt before
                // recording the secondary audit event.
                return {
                    verified: false,
                    auditInvalidCode: true,
                };
            }

            const consumed =
                await consumeEmailVerificationChallenge(
                    auth.actorType,
                    auth.actorId,
                    challenge.public_id,
                    challenge.code_hash,
                    destination,
                    connection,
                );

            if (consumed.affectedRows !== 1) {
                return {
                    verified: false,
                };
            }

            const verified =
                await markAccountEmailVerified(
                    auth.actorType,
                    auth.actorId,
                    account.email,
                    connection,
                );

            if (verified.affectedRows !== 1) {
                throw new AuthenticationError();
            }

            await invalidateEmailVerificationCodes(
                auth.actorType,
                auth.actorId,
                connection,
            );

            await cancelPendingAuthDeliveries({
                actorType: auth.actorType,
                accountId: auth.actorId,
                messageType:
                    AUTH_DELIVERY_TYPES.EMAIL_VERIFICATION,
            }, connection);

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

            const mfaVerified =
                session.mfa_verified_at !== null;

            const passwordChangeRequired =
                Number(account.must_change_password) === 1;

            // Verification changes the account's
            // security state. Revoke other sessions
            // before rotating the current credentials.

            await revokeOtherMfaSessions(
                auth,
                connection,
            );

            const rotatedSession =
                await rotateAuthenticatedSession(
                    auth,
                    connection,
                );

            const authenticationCompleted =
                !passwordChangeRequired &&
                (!mfaRequired || mfaVerified);

            const emailVerificationWasRequired =
                auth.actorType === 'client' &&
                config.auth.client.emailVerificationRequired &&
                account.email_verified_at === null;

            const identity = {
                actorType: auth.actorType,
                actorId: String(auth.actorId),
                requestId,
            };

            await recordAuthEvent(
                identity,
                {
                    operation:
                        AUTH_EVENT_OPERATION.EMAIL_VERIFIED,
                    resourceType: 'auth',
                    resourceId:
                        auth.actorPublicId ?? null,
                },
                connection,
            );

            // Optional verification must not create
            // another completed-login audit event.
            if (
                emailVerificationWasRequired &&
                authenticationCompleted
            ) {
                await recordAuthEvent(
                    identity,
                    {
                        operation:
                            AUTH_EVENT_OPERATION.LOGIN_COMPLETED,
                        resourceType: 'auth',
                        resourceId:
                            auth.sessionPublicId ?? null,
                        authenticationCompleted,
                    },
                    connection,
                );
            }

            return {
                verified: true,
                emailVerified: true,
                emailVerificationRequired: false,
                mfaRequired,
                mfaVerified,
                mfaEnrollmentRequired:
                    mfaRequired && !mfaEnabled,
                passwordChangeRequired,
                fullyAuthenticated:
                    authenticationCompleted,

                // Internal transport credentials.
                // Controllers must put the session
                // token in an HttpOnly cookie.

                ...rotatedSession,
            };
        },
    );

    // Throw only after the transaction commits.
    // Otherwise invalid-code attempt tracking
    // would be rolled back.

    if (!result.verified) {
        if (result.auditInvalidCode) {
            await recordVerificationAudit({
                auth,
                requestId,
                reasonCode:
                    'EMAIL_VERIFICATION_CODE_INVALID',
                outcome: 'failure',
            });
        }

        throw new InvalidTokenError();
    }

    return result;
}
