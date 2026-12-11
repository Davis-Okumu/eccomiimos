import { config } from '../../config/env.js';

import {
    InvalidCredentialsError,
} from '../../errors/index.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    recordLoginAttempt,
} from './auth.repository.js';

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
    withTransaction,
} from '../../database/index.js';

import {
    verifyAccountCredentials,
} from './credentials.service.js';

import {
    issueAccountSession,
} from './session-issuance.service.js';

import {
    revokeAccountSession,
    revokeAllAccountSessions,
    listAccountSessions,
} from './session.repository.js';

import {
    AUTH_EVENT_OPERATION,
} from './auth-events.policy.js';

import {
    recordAuthEvent,
} from './auth-events.service.js';

export async function loginAccount({
    actorType,
    email,
    password,
    ipAddress = null,
    userAgent = null,
    requestId = null,
}) {
    const proof = await verifyAccountCredentials({
        actorType,
        email,
        password,
        ipAddress,
        userAgent,
        requestId,
    });

    return issueAccountSession(proof, {
        ipAddress,
        userAgent,
        requestId,
    });
}

export async function logoutAccount(auth, requestId = null) {
    return withTransaction(async (connection) => {
        await revokeAccountSession(
            auth.actorType,
            auth.actorId,
            auth.sessionPublicId,
            connection,
        );

        await recordAuthEvent(
            {
                actorType: auth.actorType,
                actorId: auth.actorId,
                requestId,
            },
            {
                operation: AUTH_EVENT_OPERATION.LOGOUT,
                resourceType: 'auth',
                resourceId: auth.sessionPublicId,
            },
            connection,
        );
    });
}

export function getAccountSessions(auth) {
    return listAccountSessions(
        auth.actorType,
        auth.actorId,
    );
}

export async function revokeSession(
    auth,
    publicId,
    requestId = null,
) {
    return withTransaction(async (connection) => {
        const result = await revokeAccountSession(
            auth.actorType,
            auth.actorId,
            publicId,
            connection,
        );

        if (result.affectedRows > 0) {
            await recordAuthEvent(
                {
                    actorType: auth.actorType,
                    actorId: auth.actorId,
                    requestId,
                },
                {
                    operation:
                        AUTH_EVENT_OPERATION.SESSION_REVOKED,
                    resourceType: 'auth',
                    resourceId: publicId,
                    affectedCount: result.affectedRows,
                },
                connection,
            );
        }

        return {
            revoked: result.affectedRows === 1,
        };
    });
}

/**
 * Revoke every session belonging to the authenticated
 * account after sensitive credential verification.
 *
 * Both administrator and customer interfaces use this
 * shared operation.
 */
export async function revokeAllSessions({
    auth,
    currentPassword,
    code = null,
    requestId = null,
}) {
    const result = await withSensitiveReauthentication(
        {
            auth,
            currentPassword,
            requestId,
            operation:
                SENSITIVE_AUTH_OPERATIONS.REVOKE_ALL_SESSIONS,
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

                    // Commit the failed attempt before
                    // returning the authentication error.
                    return {
                        proofAccepted: false,
                    };
                }
            }

            const revoked =
                await revokeAllAccountSessions(
                    auth.actorType,
                    account.id,
                    connection,
                );

            if (revoked.affectedRows > 0) {
                await recordAuthEvent(
                    {
                        actorType: auth.actorType,
                        actorId: auth.actorId,
                        requestId,
                    },
                    {
                        operation:
                            AUTH_EVENT_OPERATION.SESSION_REVOKED,
                        resourceType: 'auth',
                        resourceId: account.public_id,
                        affectedCount: revoked.affectedRows,
                    },
                    connection,
                );
            }

            return {
                proofAccepted: true,
                revokedCount: revoked.affectedRows,
                reauthenticationRequired: true,
            };
        },
    );

    if (!result.proofAccepted) {
        throw new InvalidCredentialsError();
    }

    return {
        revokedCount: result.revokedCount,
        reauthenticationRequired: true,
    };
}
