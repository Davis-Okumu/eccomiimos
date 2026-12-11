import { config } from '../../config/env.js';

import {
    AuthenticationError,
    AuthorizationError,
    InvalidCredentialsError,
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
} from '../auth/auth.repository.js';

import {
    findMfaMethod,
} from '../auth/mfa.repository.js';

import {
    verifyFreshMfaProof,
} from '../auth/mfa-proof.service.js';

import {
    lockReauthenticationSession,
    countReauthenticationFailures,
    getReauthenticationLockState,
} from '../auth/reauthentication.repository.js';

import {
    REAUTHENTICATION_POLICY,
} from '../auth/reauthentication.policy.js';

import {
    assertCurrentAdministratorAccount,
    assertCurrentAdministratorSession,
} from '../roles/access-control.authorization.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    normalizeProofIdentity,
    equalProofHashes,
} from './commercial.proof.policy.js';

export const COMMERCIAL_CREDENTIAL_POLICY =
    Object.freeze({
        requireCurrentPassword: true,
        requireFreshTotp: true,
        requireExistingMfaSession: true,
        allowRecoveryCode: false,
        maximumPasswordBytes: 1024,
        maximumAttempts:
            REAUTHENTICATION_POLICY.maximumAttempts,
        attemptWindowSeconds:
            REAUTHENTICATION_POLICY.attemptWindowSeconds,
        allowNestedTransaction: false,
        allowStandaloneAuthorization: false,
    });

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction connection required.',
        );
    }
}

function validCredentials(credentials) {
    return Boolean(
        credentials &&
        typeof credentials.currentPassword === 'string' &&
        credentials.currentPassword.length > 0 &&
        Buffer.byteLength(
            credentials.currentPassword,
            'utf8',
        ) <= COMMERCIAL_CREDENTIAL_POLICY.maximumPasswordBytes &&
        typeof credentials.code === 'string' &&
        /^\d{6}$/.test(credentials.code)
    );
}

function assertIdentityBinding(auth, expected) {
    const normalized = normalizeProofIdentity(auth);

    if (
        !expected ||
        normalized.administratorId !==
            normalizeDatabaseId(expected.administratorId) ||
        normalized.sessionId !==
            normalizeDatabaseId(expected.sessionId) ||
        !equalProofHashes(
            normalized.sessionBindingHash,
            expected.sessionBindingHash,
        )
    ) {
        throw new AuthenticationError();
    }

    return normalized;
}

async function lockCurrentIdentity(
    auth,
    connection,
) {
    requireTransaction(connection);

    normalizeProofIdentity(auth);

    const account = await lockAccount(
        'admin',
        auth.actorId,
        connection,
    );

    await assertCurrentAdministratorAccount(
        auth,
        account,
        connection,
    );

    if (
        !account ||
        account.public_id !== auth.actorPublicId
    ) {
        throw new AuthenticationError();
    }

    const session =
        await lockReauthenticationSession(
            auth,
            connection,
        );

    assertCurrentAdministratorSession(
        auth,
        session,
    );

    if (
        session.public_id !== auth.sessionPublicId ||
        session.mfa_verified_at == null
    ) {
        throw new AuthorizationError();
    }

    return {
        account,
        session,
    };
}

async function recordFailure({
    account,
    requestId,
    connection,
}) {
    await recordLoginAttempt(
        'admin',
        {
            accountId: account.id,

            identifierHash: hashToken(
                `admin:${account.email}`,
                config.security.authCodePepper,
            ),

            outcome: 'failure',

            failureCode:
                'INVALID_REAUTHENTICATION',

            requestId,
        },
        connection,
    );

    // The originating proof service must commit
    // this result before returning an HTTP error.

    return Object.freeze({
        verified: false,
        reason: 'INVALID_REAUTHENTICATION',
    });
}

export function createCommercialCredentialAdapter({
    resolveTrustedAdministratorIdentity,
} = {}) {
    if (
        typeof resolveTrustedAdministratorIdentity !==
        'function'
    ) {
        throw new TypeError(
            'Trusted administrator identity resolver required.',
        );
    }

    async function resolveIdentity(
        authorizationContext,
        expected,
    ) {
        const auth =
            await resolveTrustedAdministratorIdentity(
                authorizationContext,
            );

        if (!auth) {
            throw new AuthenticationError();
        }

        assertIdentityBinding(
            auth,
            expected,
        );

        return auth;
    }

    async function assertCurrentSession({
        authorizationContext,
        identity,
    }, connection) {
        requireTransaction(connection);

        const auth = await resolveIdentity(
            authorizationContext,
            identity,
        );

        await lockCurrentIdentity(
            auth,
            connection,
        );

        return true;
    }

    async function verifyIssuanceCredentials({
        authorizationContext,
        identity,
        credentials,
        requestId = null,
    }, connection) {
        requireTransaction(connection);

        const auth = await resolveIdentity(
            authorizationContext,
            identity,
        );

        const { account } =
            await lockCurrentIdentity(
                auth,
                connection,
            );

        const lockState =
            await getReauthenticationLockState(
                'admin',
                auth.actorId,
                connection,
            );

        if (
            !lockState ||
            Number(lockState.locked ?? 0) === 1
        ) {
            throw new InvalidCredentialsError();
        }

        const failures =
            await countReauthenticationFailures(
                'admin',
                auth.actorId,
                connection,
            );

        if (
            !Number.isSafeInteger(failures) ||
            failures < 0
        ) {
            throw new Error(
                'Invalid reauthentication failure count.',
            );
        }

        if (
            failures >=
            COMMERCIAL_CREDENTIAL_POLICY.maximumAttempts
        ) {
            return Object.freeze({
                verified: false,
                reason: 'REAUTHENTICATION_RATE_LIMITED',
                retryAfter:
                    COMMERCIAL_CREDENTIAL_POLICY
                        .attemptWindowSeconds,
            });
        }

        const method = await findMfaMethod(
            'admin',
            auth.actorId,
            connection,
            { lock: true },
        );

        if (
            !method ||
            Number(method.is_enabled) !== 1 ||
            method.verified_at == null ||
            method.disabled_at != null
        ) {
            throw new AuthorizationError();
        }

        if (!validCredentials(credentials)) {
            return recordFailure({
                account,
                requestId,
                connection,
            });
        }

        const passwordVerified =
            typeof account.password_hash === 'string' &&
            await verifyPassword(
                account.password_hash,
                credentials.currentPassword,
            );

        if (!passwordVerified) {
            return recordFailure({
                account,
                requestId,
                connection,
            });
        }

        const mfaVerified =
            await verifyFreshMfaProof({
                auth,
                method,
                code: credentials.code,
                connection,
            });

        if (mfaVerified !== true) {
            return recordFailure({
                account,
                requestId,
                connection,
            });
        }

        // Existing MFA service consumes the accepted
        // authenticator time step on this connection.
        //
        // This result is not commercial authorization.
        // Permission, target, version and intent checks
        // remain the proof service's responsibility.

        return Object.freeze({
            verified: true,
        });
    }

    return Object.freeze({
        assertCurrentSession,
        verifyIssuanceCredentials,
    });
}

export const COMMERCIAL_CREDENTIAL_CAPABILITIES =
    Object.freeze({
        existingPasswordVerifier: true,
        existingMfaVerifier: true,
        existingSessionRepository: true,
        existingAccountAuthorization: true,
        persistentFailureAccounting: true,
        sharedReauthenticationRateLimit: true,
        malformedCredentialAccounting: true,
        transactionBoundCredentialVerification: true,
        sessionBindingValidation: true,
        accountFirstLocking: true,
        recoveryCodeAcceptance: false,
        standaloneFinancialAuthorization: false,
        nestedTransactions: false,
        activationReady: false,
    });
