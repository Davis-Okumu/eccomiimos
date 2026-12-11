import { config } from '../../config/env.js';

import {
    AuthenticationError,
    AuthorizationError,
    ConflictError,
    InvalidCredentialsError,
} from '../../errors/index.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    recordLoginAttempt,
} from './auth.repository.js';

import {
    isMfaMandatory,
} from './mfa.policy.js';

import {
    invalidateRecoveryCodes,
    revokeOtherMfaSessions,
} from './mfa.repository.js';

import {
    removeMfaMethod,
    clearSessionMfaState,
} from './mfa-management.repository.js';

import {
    generateRecoveryCodeBatch,
} from './recovery.service.js';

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
    rotateAuthenticatedSession,
} from './session-rotation.service.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

async function recordProofFailure({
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

async function requireFreshProof({
    auth,
    account,
    method,
    code,
    requestId,
    connection,
}) {
    const valid = await verifyFreshMfaProof({
        auth,
        method,
        code,
        connection,
    });

    if (!valid) {
        await recordProofFailure({
            auth,
            account,
            requestId,
            connection,
        });
    }

    return valid;
}

export async function disableMfa({
    auth,
    currentPassword,
    code,
    requestId = null,
}) {
    const result = await withSensitiveReauthentication(
        {
            auth,
            currentPassword,
            requestId,
            operation:
                SENSITIVE_AUTH_OPERATIONS.DISABLE_MFA,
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

            if (
                isMfaMandatory(
                    auth.actorType,
                    account,
                )
            ) {
                throw new AuthorizationError(
                    'MFA is mandatory for this account.',
                );
            }

            const valid = await requireFreshProof({
                auth,
                account,
                method,
                code,
                requestId,
                connection,
            });

            if (!valid) {
                return { proofAccepted: false };
            }

            await invalidateRecoveryCodes(
                auth.actorType,
                auth.actorId,
                connection,
            );

            const removed = await removeMfaMethod(
                auth.actorType,
                auth.actorId,
                connection,
            );

            if (removed.affectedRows !== 1) {
                throw new ConflictError();
            }

            await revokeOtherMfaSessions(
                auth,
                connection,
            );

            const cleared = await clearSessionMfaState(
                auth,
                connection,
            );

            if (cleared.affectedRows !== 1) {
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
                        AUTH_EVENT_OPERATION.MFA_DISABLED,
                    resourceType: 'auth',
                },
                connection,
            );

            return {
                proofAccepted: true,
                enabled: false,
                ...credentials,
            };
        },
    );

    if (!result.proofAccepted) {
        throw new InvalidCredentialsError();
    }

    const { proofAccepted, ...data } = result;

    return data;
}

export async function regenerateRecoveryCodes({
    auth,
    currentPassword,
    code,
    requestId = null,
}) {
    const result = await withSensitiveReauthentication(
        {
            auth,
            currentPassword,
            requestId,
            operation:
                SENSITIVE_AUTH_OPERATIONS
                    .REGENERATE_RECOVERY_CODES,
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

            const valid = await requireFreshProof({
                auth,
                account,
                method,
                code,
                requestId,
                connection,
            });

            if (!valid) {
                return { proofAccepted: false };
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
                        AUTH_EVENT_OPERATION.RECOVERY_CODES_REGENERATED,
                    resourceType: 'auth',
                },
                connection,
            );

            return {
                proofAccepted: true,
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

    return data;
}