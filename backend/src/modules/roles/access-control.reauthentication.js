import { config } from '../../config/env.js';

import {
    AuthenticationError,
    InvalidCredentialsError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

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
    countReauthenticationFailures,
    lockReauthenticationSession,
    getReauthenticationLockState,
} from '../auth/reauthentication.repository.js';

import {
    REAUTHENTICATION_POLICY,
} from '../auth/reauthentication.policy.js';

import {
    findMfaMethod,
} from '../auth/mfa.repository.js';

import {
    verifyFreshMfaProof,
} from '../auth/mfa-proof.service.js';

import {
    assertCurrentAdministratorAccount,
    assertCurrentAdministratorSession,
} from './access-control.authorization.js';

import {
    assertAccessControlContext,
    getAccessControlConnection,
} from './access-control.transaction.js';

/**
 * Internal access-control credential verification.
 *
 * This module never opens a database transaction.
 * It must operate inside the originating coordinator.
 *
 * Credential failures are returned rather than thrown
 * after recording a failed attempt. The final coordinator
 * must commit the failure before returning an HTTP error.
 *
 * Successful verification does not independently grant
 * permission to mutate roles or permission assignments.
 */

export const ACCESS_CONTROL_REAUTHENTICATION_POLICY =
    Object.freeze({
        requireCurrentPassword: true,
        requireFreshTotp: true,
        allowRecoveryCode: false,
        maximumPasswordBytes: 1024,
        maximumAttempts:
            REAUTHENTICATION_POLICY.maximumAttempts,
        attemptWindowSeconds:
            REAUTHENTICATION_POLICY.attemptWindowSeconds,
        allowNestedTransaction: false,
        allowStandaloneMutation: false,
    });

const attemptedContexts = new WeakSet();
const verifiedProofs = new WeakMap();

function validPasswordInput(password) {
    return typeof password === 'string'
        && password.length > 0
        && Buffer.byteLength(password, 'utf8')
            <= ACCESS_CONTROL_REAUTHENTICATION_POLICY
                .maximumPasswordBytes;
}

function validTotpInput(code) {
    return typeof code === 'string'
        && /^\d{6}$/.test(code);
}

/**
 * Classify malformed credentials without throwing.
 *
 * Rejected credential attempts must be recorded
 * after validating the originating session and
 * applying the shared reauthentication rate limit.
 */
function hasValidCredentialInput(credentials) {
    return Boolean(
        credentials
        && validPasswordInput(
            credentials.currentPassword,
        )
        && validTotpInput(credentials.code),
    );
}

function assertOriginalIdentity(context, auth) {
    assertAccessControlContext(context);

    if (
        !auth
        || auth.actorType !== 'admin'
        || context.auth.actorType !== 'admin'
        || String(auth.actorId) !== context.auth.actorId
        || String(auth.sessionId) !== context.auth.sessionId
        || typeof auth.csrfTokenHash !== 'string'
        || typeof context.auth.csrfTokenHash !== 'string'
        || !/^[a-f0-9]{64}$/i.test(
            context.auth.csrfTokenHash,
        )
        || auth.csrfTokenHash !== context.auth.csrfTokenHash
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType: 'admin',
        actorId: context.auth.actorId,
        sessionId: context.auth.sessionId,
        csrfTokenHash: context.auth.csrfTokenHash,
    });
}

async function recordCredentialFailure(
    context,
    account,
    connection,
) {
    await recordLoginAttempt(
        'admin',
        {
            accountId: account.id,
            identifierHash: hashToken(
                `admin:${account.email}`,
                config.security.authCodePepper,
            ),
            outcome: 'failure',
            failureCode: 'INVALID_REAUTHENTICATION',
            requestId: context.requestId,
        },
        connection,
    );

    return Object.freeze({
        verified: false,
        reason: 'INVALID_REAUTHENTICATION',
    });
}

/**
 * Verify credentials once per active coordinator context.
 *
 * The original authenticated request identity must
 * match the transaction-validated authorization context,
 * including the administrator session and CSRF hash.
 *
 * Malformed passwords and TOTP codes are accounted for
 * using the same persistent failure mechanism as other
 * rejected credential attempts.
 */

export async function verifyAccessControlCredentials(
    context,
    {
        auth,
        currentPassword,
        code,
    } = {},
) {
    const connection =
        getAccessControlConnection(context);

    const identity =
        assertOriginalIdentity(context, auth);


    if (attemptedContexts.has(context)) {
        throw new AuthorizationError();
    }

    attemptedContexts.add(context);

    // The coordinator already owns these locks.
    // Re-reading them on the same connection verifies
    // the current account and session without nesting
    // another transaction.

    const account = await lockAccount(
        'admin',
        identity.actorId,
        connection,
    );

    await assertCurrentAdministratorAccount(
        identity,
        account,
        connection,
    );

    if (
        account.public_id !== context.auth.actorPublicId
    ) {
        throw new AuthenticationError();
    }

    const session =
        await lockReauthenticationSession(
            identity,
            connection,
        );

    assertCurrentAdministratorSession(
        identity,
        session,
    );

    if (
        session.public_id !== context.auth.sessionPublicId
        || session.mfa_verified_at == null
    ) {
        throw new AuthorizationError();
    }

    const lockState =
        await getReauthenticationLockState(
            'admin',
            identity.actorId,
            connection,
        );

    if (
        !lockState
        || Number(lockState.locked ?? 0) === 1
    ) {
        throw new InvalidCredentialsError();
    }

    const failures =
        await countReauthenticationFailures(
            'admin',
            identity.actorId,
            connection,
        );

    if (
        !Number.isSafeInteger(failures)
        || failures < 0
    ) {
        throw new Error(
            'Invalid reauthentication attempt count.',
        );
    }

    if (
        failures >=
        ACCESS_CONTROL_REAUTHENTICATION_POLICY
            .maximumAttempts
    ) {
        return Object.freeze({
            verified: false,
            reason: 'REAUTHENTICATION_RATE_LIMITED',
            retryAfter:
                ACCESS_CONTROL_REAUTHENTICATION_POLICY
                    .attemptWindowSeconds,
        });
    }

    const method = await findMfaMethod(
        'admin',
        identity.actorId,
        connection,
        { lock: true },
    );

    if (
        !method
        || Number(method.is_enabled) !== 1
        || method.verified_at == null
        || method.disabled_at != null
    ) {
        throw new AuthorizationError();
    }

    // Malformed credentials count as failed attempts.
    // The originating account and session have already
    // been validated and the rate limit has been applied.
    if (!hasValidCredentialInput({
        currentPassword,
        code,
    })) {
        return recordCredentialFailure(
            context,
            account,
            connection,
        );
    }

    const passwordVerified =
        typeof account.password_hash === 'string'
        && await verifyPassword(
            account.password_hash,
            currentPassword,
        );

    if (!passwordVerified) {
        return recordCredentialFailure(
            context,
            account,
            connection,
        );
    }

    const mfaVerified = await verifyFreshMfaProof({
        auth: identity,
        method,
        code,
        connection,
    });

    if (mfaVerified !== true) {
        return recordCredentialFailure(
            context,
            account,
            connection,
        );
    }

    // The MFA time step has now been consumed on
    // the originating transaction connection.

    const proof = Object.freeze({
        actorId: identity.actorId,
        sessionId: identity.sessionId,
        csrfTokenHash: identity.csrfTokenHash,
        targetScope: context.targetScope,
        requestId: context.requestId,
        passwordVerified: true,
        mfaVerified: true,
    });

    verifiedProofs.set(context, proof);

    return Object.freeze({
        verified: true,
        proof,
    });
}

/**
 * Validate a proof against its originating context.
 * An externally constructed object cannot pass this check.
 */

export function assertAccessControlCredentialProof(
    context,
    proof,
) {
    assertAccessControlContext(context);

    if (
        !proof
        || verifiedProofs.get(context) !== proof
        || proof.passwordVerified !== true
        || proof.mfaVerified !== true
        || proof.actorId !== context.auth.actorId
        || proof.sessionId !== context.auth.sessionId
        || typeof proof.csrfTokenHash !== 'string'
        || proof.csrfTokenHash !== context.auth.csrfTokenHash
        || proof.targetScope !== context.targetScope
        || proof.requestId !== context.requestId
    ) {
        throw new AuthorizationError();
    }

    return true;
}

/**
 * Consume a successful proof once.
 *
 * This only consumes the internal credential proof.
 * Mutation authorization remains the responsibility
 * of the final transaction coordinator.
 */

export function consumeAccessControlCredentialProof(
    context,
    proof,
) {
    assertAccessControlCredentialProof(
        context,
        proof,
    );

    verifiedProofs.delete(context);

    return true;
}