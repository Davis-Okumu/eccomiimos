import {
    generateSecret,
    generateURI,
    verify,
} from 'otplib';

import QRCode from 'qrcode';

import { config } from '../../config/env.js';

import {
    AuthenticationError,
    ConflictError,
    InvalidCredentialsError,
} from '../../errors/index.js';

import {
    encryptText,
    sha256,
} from '../../utils/crypto.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    recordLoginAttempt,
} from './auth.repository.js';

import {
    MFA_POLICY,
    createMfaEncryptionContext,
} from './mfa.policy.js';

import {
    markSessionMfaVerified,
    revokeOtherMfaSessions,
} from './mfa.repository.js';

import {
    verifyFreshMfaProof,
} from './mfa-proof.service.js';

import {
    withSensitiveReauthentication,
} from './reauthentication.service.js';

import {
    SENSITIVE_AUTH_OPERATIONS,
} from './reauthentication.policy.js';

import {
    createEnrollmentChallenge,
    readEnrollmentChallenge,
} from './mfa-enrollment-challenge.service.js';

import {
    replaceActiveMfaMethod,
    incrementIdentitySecurityVersion,
} from './mfa-replacement.repository.js';

import {
    generateRecoveryCodeBatch,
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

const REPLACEMENT_PURPOSE = 'replacement';

function getMethodVersion(method) {
    if (
        !method ||
        Number(method.is_enabled) !== 1
    ) {
        throw new ConflictError(
            'An enabled authenticator is required.',
        );
    }

    return sha256(
        JSON.stringify([
            String(method.id),
            method.public_id,
            method.encrypted_secret,
            Number(method.encryption_key_version),
        ]),
    );
}

async function recordReplacementFailure({
    auth,
    account,
    requestId,
    connection,
}) {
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

async function verifyReplacementCode(secret, code) {
    if (
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code)
    ) {
        return null;
    }

    const result = await verify({
        strategy: 'totp',
        secret,
        token: code,
        algorithm: MFA_POLICY.algorithm,
        digits: MFA_POLICY.digits,
        period: MFA_POLICY.period,
        epochTolerance: MFA_POLICY.epochTolerance,
    });

    if (
        result.valid !== true ||
        !Number.isSafeInteger(result.timeStep) ||
        result.timeStep < 0
    ) {
        return null;
    }

    return result.timeStep;
}

export async function beginMfaReplacement({
    auth,
    currentPassword,
    currentCode,
    requestId = null,
}) {
    const result = await withSensitiveReauthentication(
        {
            auth,
            currentPassword,
            requestId,
            operation:
                SENSITIVE_AUTH_OPERATIONS.REPLACE_MFA,
        },
        async ({
            connection,
            account,
            method,
            mfaEnabled,
        }) => {
            if (!mfaEnabled) {
                throw new ConflictError(
                    'MFA is not enabled.',
                );
            }

            const methodVersion =
                getMethodVersion(method);

            const currentCodeValid =
                await verifyFreshMfaProof({
                    auth,
                    method,
                    code: currentCode,
                    connection,
                });

            if (!currentCodeValid) {
                await recordReplacementFailure({
                    auth,
                    account,
                    requestId,
                    connection,
                });

                return {
                    proofAccepted: false,
                };
            }

            const secret = generateSecret({
                length: MFA_POLICY.secretBytes,
            });

            const challenge =
                createEnrollmentChallenge({
                    auth,
                    purpose: REPLACEMENT_PURPOSE,
                    secret,
                    accountVersion:
                        account.row_version,
                    methodVersion,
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

            await recordAuditEvent({
                auth,
                action: 'update',
                resourceType: 'auth',
                requestId,
                metadata: {
                    reasonCode:
                        'MFA_REPLACEMENT_STARTED',
                },
            }, connection);

            return {
                proofAccepted: true,
                secret,
                qrCode,
                ...challenge,
            };
        },
    );

    if (!result.proofAccepted) {
        throw new InvalidCredentialsError();
    }

    const { proofAccepted, ...data } = result;

    return data;
}

export async function confirmMfaReplacement({
    auth,
    currentPassword,
    currentCode,
    replacementCode,
    challenge,
    requestId = null,
}) {
    const result = await withSensitiveReauthentication(
        {
            auth,
            currentPassword,
            requestId,
            operation:
                SENSITIVE_AUTH_OPERATIONS.REPLACE_MFA,
        },
        async ({
            connection,
            account,
            method,
            mfaEnabled,
        }) => {
            if (!mfaEnabled) {
                throw new ConflictError(
                    'MFA is not enabled.',
                );
            }

            const methodVersion =
                getMethodVersion(method);

            const enrollment =
                readEnrollmentChallenge({
                    auth,
                    purpose: REPLACEMENT_PURPOSE,
                    challenge,
                    accountVersion:
                        account.row_version,
                    methodVersion,
                });

            const currentCodeValid =
                await verifyFreshMfaProof({
                    auth,
                    method,
                    code: currentCode,
                    connection,
                });

            if (!currentCodeValid) {
                await recordReplacementFailure({
                    auth,
                    account,
                    requestId,
                    connection,
                });

                return {
                    proofAccepted: false,
                };
            }

            const timeStep =
                await verifyReplacementCode(
                    enrollment.secret,
                    replacementCode,
                );

            if (timeStep === null) {
                await recordReplacementFailure({
                    auth,
                    account,
                    requestId,
                    connection,
                });

                return {
                    proofAccepted: false,
                };
            }

            const encryptedSecret = encryptText(
                enrollment.secret,
                config.security.encryptionKey,
                createMfaEncryptionContext(
                    auth.actorType,
                    auth.actorId,
                ),
            );

            const replaced =
                await replaceActiveMfaMethod({
                    auth,
                    method,
                    encryptedSecret,
                    timeStep,
                    connection,
                });

            if (replaced.affectedRows !== 1) {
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

            const verified =
                await markSessionMfaVerified(
                    auth,
                    connection,
                );

            if (verified.affectedRows !== 1) {
                throw new AuthenticationError();
            }

            const credentials =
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
                        AUTH_EVENT_OPERATION.MFA_REPLACED,
                    resourceType: 'auth',
                },
                connection,
            );

            return {
                proofAccepted: true,
                enabled: true,
                replaced: true,
                mfaVerified: true,
                recoveryCodes:
                    recovery.recoveryCodes,
                ...credentials,
            };
        },
    );

    if (!result.proofAccepted) {
        throw new InvalidCredentialsError();
    }

    const { proofAccepted, ...data } = result;

    // Internal session token must be delivered
    // through an HttpOnly cookie by the controller.
    return data;
}