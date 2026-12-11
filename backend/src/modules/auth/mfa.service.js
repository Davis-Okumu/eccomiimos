import {
    generateSecret,
    generateURI,
    verify,
} from 'otplib';

import QRCode from 'qrcode';

import { config } from '../../config/env.js';

import {
    isMfaMandatory,
} from './mfa.policy.js';

import {
    withTransaction,
    queryOne,
} from '../../database/index.js';

import {
    AuthenticationError,
    AuthorizationError,
    InvalidCredentialsError,
    ConflictError,
    RateLimitError,
} from '../../errors/index.js';

import {
    encryptText,
    decryptText,
} from '../../utils/crypto.utils.js';

import {
    verifyPassword,
} from '../../utils/password.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    getIdentityTables,
    lockAccount,
    recordLoginAttempt,
} from './auth.repository.js';

import {
    assertAccountAvailable,
} from './auth.policy.js';

import {
    MFA_POLICY,
    createMfaEncryptionContext,
} from './mfa.policy.js';

import {
    findMfaMethod,
    createMfaMethod,
    replacePendingMfaSecret,
    enableMfaMethod,
    consumeMfaTimeStep,
    lockMfaSession,
    markSessionMfaVerified,
    revokeOtherMfaSessions,
} from './mfa.repository.js';

import {
    generateRecoveryCodeBatch,
    verifyAndConsumeRecoveryCode,
} from './recovery.service.js';

import {
    rotateAuthenticatedSession,
} from './session-rotation.service.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

import {
    createEnrollmentChallenge,
    readEnrollmentChallenge,
} from './mfa-enrollment-challenge.service.js';

import {
    incrementIdentitySecurityVersion,
} from './mfa-replacement.repository.js';

import {
    getReauthenticationLockState,
} from './reauthentication.repository.js';

const MFA_IDENTITY_OPERATIONS = Object.freeze({
    ENROLLMENT: 'enrollment',
    LOGIN_CHALLENGE: 'login_challenge',
});

async function lockIdentity(
    auth,
    connection,
    operation,
) {
    if (
        !Object.values(
            MFA_IDENTITY_OPERATIONS,
        ).includes(operation)
    ) {
        throw new TypeError(
            'Invalid MFA identity operation.',
        );
    }

    if (!connection) {
        throw new TypeError(
            'Transaction connection required.',
        );
    }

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

    // Preserve account-first locking order.
    const account = await lockAccount(
        auth.actorType,
        auth.actorId,
        connection,
    );

    assertAccountAvailable(account);

    // Use authoritative database time instead of
    // parsing a database timestamp with Date.now().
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

    const session = await lockMfaSession(
        auth,
        connection,
    );

    if (!session) {
        throw new AuthenticationError();
    }

    // Login MFA challenges retain their short lifetime.
    // Enrollment has a separate encrypted challenge
    // and requires the current account password.
    if (
        operation ===
            MFA_IDENTITY_OPERATIONS.LOGIN_CHALLENGE &&
        Number(session.challenge_fresh) !== 1
    ) {
        throw new AuthenticationError();
    }

    return { account, session };
}

async function assertMfaAttemptLimit(auth, connection) {
    const { prefix, owner } = getIdentityTables(
        auth.actorType,
    );

    const result = await queryOne(
        `SELECT COUNT(*) AS total
         FROM ${prefix}_login_attempts
         WHERE ${owner} = ?
           AND outcome = 'failure'
           AND failure_code = 'INVALID_MFA_CODE'
           AND attempted_at >
               TIMESTAMPADD(
                   SECOND, -600, UTC_TIMESTAMP(6)
               )`,
        [auth.actorId],
        connection,
    );

    if (
        Number(result.total) >=
        MFA_POLICY.maximumAttempts
    ) {
        throw new RateLimitError(600);
    }
}

async function recordMfaFailure(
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
        failureCode: 'INVALID_MFA_CODE',
        requestId,
    }, connection);

}

async function recordCommittedMfaFailure(
    auth,
    requestId,
    operation,
) {
    await recordAuthEvent(
        {
            actorType: auth.actorType,
            actorId: auth.actorId,
            requestId,
        },
        {
            operation,
        },
    );
}

function getEncryptionContext(auth) {
    return createMfaEncryptionContext(
        auth.actorType,
        auth.actorId,
    );
}

async function verifyAuthenticatorCode(
    auth,
    method,
    code,
) {
    if (
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code) ||
        Number(method.encryption_key_version) !== 1
    ) {
        return null;
    }

    const secret = decryptText(
        method.encrypted_secret,
        config.security.encryptionKey,
        getEncryptionContext(auth),
    );

    const options = {
        strategy: 'totp',
        secret,
        token: code,
        algorithm: MFA_POLICY.algorithm,
        digits: MFA_POLICY.digits,
        period: MFA_POLICY.period,
        epochTolerance: MFA_POLICY.epochTolerance,
    };

    if (method.last_used_counter !== null) {
        const previous = Number(method.last_used_counter);

        if (!Number.isSafeInteger(previous)) {
            throw new Error('Invalid stored MFA counter.');
        }

        options.afterTimeStep = previous;
    }

    const result = await verify(options);

    if (
        result.valid !== true ||
        !Number.isSafeInteger(result.timeStep) ||
        result.timeStep < 0
    ) {
        return null;
    }

    return result.timeStep;
}

const INITIAL_ENROLLMENT_PURPOSE = 'initial_enrollment';

async function verifyEnrollmentPassword({
    auth,
    account,
    currentPassword,
    requestId,
    connection,
}) {
    const valid =
        typeof currentPassword === 'string' &&
        currentPassword.length > 0 &&
        Buffer.byteLength(
            currentPassword,
            'utf8',
        ) <= 1024 &&
        typeof account.password_hash === 'string' &&
        await verifyPassword(
            account.password_hash,
            currentPassword,
        );

    if (!valid) {
        await recordMfaFailure(
            auth,
            account,
            requestId,
            connection,
        );
    }

    return valid;
}

async function verifyInitialEnrollmentCode({
    auth,
    secret,
    code,
}) {
    const encryptedSecret = encryptText(
        secret,
        config.security.encryptionKey,
        getEncryptionContext(auth),
    );

    const timeStep = await verifyAuthenticatorCode(
        auth,
        {
            encrypted_secret: encryptedSecret,
            encryption_key_version:
                MFA_POLICY.encryptionKeyVersion,
            last_used_counter: null,
        },
        code,
    );

    if (timeStep === null) {
        return null;
    }

    return {
        encryptedSecret,
        timeStep,
    };
}

export async function beginMfaEnrollment({
    auth,
    currentPassword,
    requestId = null,
}) {
    const result = await withTransaction(
        async (connection) => {
            const { account } = await lockIdentity(
                auth,
                connection,
                MFA_IDENTITY_OPERATIONS.ENROLLMENT,
            );

            await assertMfaAttemptLimit(
                auth,
                connection,
            );

            const passwordValid =
                await verifyEnrollmentPassword({
                    auth,
                    account,
                    currentPassword,
                    requestId,
                    connection,
                });

            if (!passwordValid) {
                return {
                    authenticationFailure:
                        AUTH_EVENT_OPERATION.REAUTHENTICATION_FAILED,
                };
            }

            const existing = await findMfaMethod(
                auth.actorType,
                auth.actorId,
                connection,
                { lock: true },
            );

            if (
                Number(
                    existing?.is_enabled ?? 0,
                ) === 1
            ) {
                throw new ConflictError(
                    'MFA is already enabled.',
                );
            }

            const secret = generateSecret({
                length: MFA_POLICY.secretBytes,
            });

            const challenge =
                createEnrollmentChallenge({
                    auth,
                    purpose:
                        INITIAL_ENROLLMENT_PURPOSE,
                    secret,
                    accountVersion:
                        account.row_version,
                    methodVersion: null,
                });

            const uri = generateURI({
                strategy: 'totp',
                issuer: config.auth.mfa.issuer,
                label:
                    `${auth.actorType}:${account.email}`,
                secret,
                algorithm: MFA_POLICY.algorithm,
                digits: MFA_POLICY.digits,
                period: MFA_POLICY.period,
            });

            const qrCode = await QRCode.toDataURL(
                uri,
                {
                    errorCorrectionLevel: 'M',
                    width: 256,
                    margin: 2,
                },
            );

            await recordAuthEvent(
                {
                    actorType: auth.actorType,
                    actorId: auth.actorId,
                    requestId,
                },
                {
                    operation:
                        AUTH_EVENT_OPERATION.MFA_ENROLLMENT_STARTED,
                    resourceType: 'auth',
                },
                connection,
            );

            // No pending authenticator secret is
            // written to the database at initiation.

            return {
                secret,
                qrCode,
                ...challenge,
            };
        },
    );

    if (result?.authenticationFailure) {
        await recordCommittedMfaFailure(
            auth,
            requestId,
            result.authenticationFailure,
        );

        throw new InvalidCredentialsError();
    }

    if (!result) {
        throw new InvalidCredentialsError();
    }

    return result;
}

export async function confirmMfaEnrollment({
    auth,
    currentPassword,
    challenge,
    code,
    requestId = null,
}) {
    const result = await withTransaction(
        async (connection) => {
            const { account, session } = await lockIdentity(
                auth,
                connection,
                MFA_IDENTITY_OPERATIONS.ENROLLMENT,
            );

            await assertMfaAttemptLimit(
                auth,
                connection,
            );

            const passwordValid =
                await verifyEnrollmentPassword({
                    auth,
                    account,
                    currentPassword,
                    requestId,
                    connection,
                });

            if (!passwordValid) {
                return {
                    authenticationFailure:
                        AUTH_EVENT_OPERATION.REAUTHENTICATION_FAILED,
                };
            }

            const existing = await findMfaMethod(
                auth.actorType,
                auth.actorId,
                connection,
                { lock: true },
            );

            if (
                Number(
                    existing?.is_enabled ?? 0,
                ) === 1
            ) {
                throw new ConflictError(
                    'MFA is already enabled.',
                );
            }

            const enrollment =
                readEnrollmentChallenge({
                    auth,
                    purpose:
                        INITIAL_ENROLLMENT_PURPOSE,
                    challenge,
                    accountVersion:
                        account.row_version,
                    methodVersion: null,
                });

            const verification =
                await verifyInitialEnrollmentCode({
                    auth,
                    secret: enrollment.secret,
                    code,
                });

            if (!verification) {
                await recordMfaFailure(
                    auth,
                    account,
                    requestId,
                    connection,
                );

                return {
                    authenticationFailure:
                        AUTH_EVENT_OPERATION.MFA_FAILED,
                };
            }

            let stored;

            if (existing) {
                stored =
                    await replacePendingMfaSecret(
                        auth.actorType,
                        auth.actorId,
                        verification.encryptedSecret,
                        connection,
                    );
            } else {
                stored = await createMfaMethod(
                    auth.actorType,
                    auth.actorId,
                    verification.encryptedSecret,
                    connection,
                );
            }

            if (stored.affectedRows !== 1) {
                throw new ConflictError();
            }

            const enabled = await enableMfaMethod(
                auth.actorType,
                auth.actorId,
                verification.timeStep,
                connection,
            );

            if (enabled.affectedRows !== 1) {
                throw new ConflictError();
            }

            const version =
                await incrementIdentitySecurityVersion(
                    auth,
                    account.row_version,
                    connection,
                );

            if (version.affectedRows !== 1) {
                throw new ConflictError();
            }

            const recovery =
                await generateRecoveryCodeBatch(
                    auth.actorType,
                    auth.actorId,
                    connection,
                );

            await revokeOtherMfaSessions(
                auth,
                connection,
            );

            const updated =
                await markSessionMfaVerified(
                    auth,
                    connection,
                );

            if (updated.affectedRows !== 1) {
                throw new AuthenticationError();
            }

            const rotatedSession =
                await rotateAuthenticatedSession(
                    auth,
                    connection,
                );

            await recordAuthEvent(
                {
                    actorType: auth.actorType,
                    actorId: auth.actorId,
                    requestId,
                },
                {
                    operation:
                        AUTH_EVENT_OPERATION.MFA_ENABLED,
                    resourceType: 'auth',
                },
                connection,
            );

            const authenticationCompleted =
                isMfaMandatory(auth.actorType, account) &&
                session.mfa_verified_at === null &&
                !Boolean(account.must_change_password) &&
                !(
                    auth.actorType === 'client' &&
                    config.auth.client.emailVerificationRequired &&
                    account.email_verified_at === null
                );

            // Only mandatory enrollment that removes
            // the final authentication restriction
            // may complete the original login.
            if (authenticationCompleted) {
                await recordAuthEvent(
                    {
                        actorType: auth.actorType,
                        actorId: auth.actorId,
                        requestId,
                    },
                    {
                        operation:
                            AUTH_EVENT_OPERATION.LOGIN_COMPLETED,
                        resourceType: 'auth',
                        resourceId: auth.sessionPublicId,
                        authenticationCompleted,
                    },
                    connection,
                );
            }

            return {
                ...rotatedSession,
                enabled: true,
                mfaVerified: true,
                recoveryCodes:
                    recovery.recoveryCodes,
                passwordChangeRequired:
                    Boolean(
                        account.must_change_password,
                    ),
                emailVerificationRequired:
                    auth.actorType === 'client' &&
                    config.auth.client
                        .emailVerificationRequired &&
                    account.email_verified_at === null,
            };
        },
    );

    if (result?.authenticationFailure) {
        await recordCommittedMfaFailure(
            auth,
            requestId,
            result.authenticationFailure,
        );

        throw new InvalidCredentialsError();
    }

    if (!result) {
        throw new InvalidCredentialsError();
    }

    return result;
}


export async function completeMfaChallenge({
    auth,
    code,
    recoveryCode,
    requestId = null,
}) {
    const result = await withTransaction(
        async (connection) => {
            const { account, session } = await lockIdentity(
                auth,
                connection,
                MFA_IDENTITY_OPERATIONS.LOGIN_CHALLENGE,
            );

            if (session.mfa_verified_at !== null) {
                throw new ConflictError(
                    'MFA challenge already completed.',
                );
            }

            await assertMfaAttemptLimit(auth, connection);

            const method = await findMfaMethod(
                auth.actorType,
                auth.actorId,
                connection,
                { lock: true },
            );

            if (!method || Number(method.is_enabled) !== 1) {
                throw new AuthorizationError();
            }

            let valid = false;

            if (recoveryCode !== undefined) {
                valid = await verifyAndConsumeRecoveryCode(
                    auth.actorType,
                    auth.actorId,
                    recoveryCode,
                    connection,
                );
            } else {
                const timeStep =
                    await verifyAuthenticatorCode(
                        auth,
                        method,
                        code,
                    );

                if (timeStep !== null) {
                    const consumed =
                        await consumeMfaTimeStep(
                            auth.actorType,
                            auth.actorId,
                            timeStep,
                            connection,
                        );

                    valid = consumed.affectedRows === 1;
                }
            }

            if (!valid) {
                await recordMfaFailure(
                    auth,
                    account,
                    requestId,
                    connection,
                );

                return {
                    authenticationFailure:
                        AUTH_EVENT_OPERATION.MFA_FAILED,
                };
            }

            const updated = await markSessionMfaVerified(
                auth,
                connection,
            );

            if (updated.affectedRows !== 1) {
                throw new AuthenticationError();
            }

            const rotatedSession =
                await rotateAuthenticatedSession(
                    auth,
                    connection,
                );

            const authenticationCompleted =
                !Boolean(account.must_change_password) &&
                !(
                    auth.actorType === 'client' &&
                    config.auth.client.emailVerificationRequired &&
                    account.email_verified_at === null
                );

            // Successful MFA proof is distinct from
            // fully completed account authentication.
            await recordAuditEvent({
                auth,
                action: 'update',
                resourceType: 'auth',
                resourceId: auth.sessionPublicId,
                requestId,
                metadata: {
                    reasonCode:
                        recoveryCode !== undefined
                            ? 'MFA_RECOVERY_CODE_USED'
                            : 'MFA_VERIFIED',
                },
            }, connection);

            if (authenticationCompleted) {
                await recordAuthEvent(
                    {
                        actorType: auth.actorType,
                        actorId: auth.actorId,
                        requestId,
                    },
                    {
                        operation:
                            AUTH_EVENT_OPERATION.LOGIN_COMPLETED,
                        resourceType: 'auth',
                        resourceId: auth.sessionPublicId,
                        authenticationCompleted,
                    },
                    connection,
                );
            }

            return {
                ...rotatedSession,
                mfaVerified: true,
                passwordChangeRequired:
                    Boolean(account.must_change_password),
                emailVerificationRequired:
                    auth.actorType === 'client' &&
                    config.auth.client.emailVerificationRequired &&
                    account.email_verified_at === null,
            };
        },
    );

    if (result?.authenticationFailure) {
        await recordCommittedMfaFailure(
            auth,
            requestId,
            result.authenticationFailure,
        );

        throw new InvalidCredentialsError();
    }

    if (!result) {
        throw new InvalidCredentialsError();
    }

    return result;
}