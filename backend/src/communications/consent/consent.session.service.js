import { config } from '../../config/env.js';

import {
    AuthenticationError,
    AuthorizationError,
} from '../../errors/index.js';

import {
    lockAccount,
} from '../../modules/auth/auth.repository.js';

import {
    assertAccountAvailable,
} from '../../modules/auth/auth.policy.js';

import {
    lockReauthenticationSession,
    getReauthenticationLockState,
} from '../../modules/auth/reauthentication.repository.js';

import {
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    resolveOwnConsentOwner,
} from './consent.authorization.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Transaction connection is required.',
        );
    }
}

function assertAuthenticationContext(auth) {
    if (
        !auth ||
        !['admin', 'client'].includes(auth.actorType) ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    normalizeCommunicationDatabaseId(auth.actorId);
    normalizeCommunicationDatabaseId(auth.sessionId);

    return resolveOwnConsentOwner(auth);
}

/**
 * Revalidate an authenticated account and session inside
 * the caller's existing transaction.
 *
 * Lock ordering:
 * 1. Account
 * 2. Session
 * 3. Communication recipient and fingerprint identity
 * 4. Consent and suppression records
 * 5. Audit insertion
 *
 * Authentication must originate from trusted middleware.
 */
export async function assertCurrentConsentSession(
    auth,
    connection,
) {
    requireTransaction(connection);

    const owner = assertAuthenticationContext(auth);

    const account = await lockAccount(
        auth.actorType,
        owner.ownerId,
        connection,
    );

    if (
        !account ||
        String(account.id) !== owner.ownerId ||
        account.status !== 'active' ||
        account.archived_at !== null
    ) {
        throw new AuthorizationError();
    }

    assertAccountAvailable(account);

    const lockState = await getReauthenticationLockState(
        auth.actorType,
        owner.ownerId,
        connection,
    );

    if (
        !lockState ||
        ![null, 0, 1].includes(lockState.locked) ||
        lockState.locked === 1
    ) {
        throw new AuthorizationError();
    }

    if (Number(account.must_change_password) !== 0) {
        throw new AuthorizationError();
    }

    const session = await lockReauthenticationSession(
        auth,
        connection,
    );

    if (
        !session ||
        String(session.id) !== String(auth.sessionId) ||
        session.public_id !== auth.sessionPublicId
    ) {
        throw new AuthenticationError();
    }

    const accountMfaRequired =
        Number(account.mfa_required);

    if (![0, 1].includes(accountMfaRequired)) {
        throw new AuthorizationError();
    }

    const mfaRequired =
        accountMfaRequired === 1 ||
        (
            auth.actorType === 'admin' &&
            config.auth.admin.mfaRequired === true
        );

    if (
        mfaRequired &&
        !session.mfa_verified_at
    ) {
        throw new AuthorizationError();
    }

    if (
        auth.actorType === 'client' &&
        config.auth.client.emailVerificationRequired &&
        !account.email_verified_at
    ) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        owner,
        sessionVerified: true,
        accountVerified: true,
    });
}

export function getConsentSessionCapabilities() {
    return Object.freeze({
        administratorSessions: true,
        clientSessions: true,
        accountLockRequested: true,
        sessionLockRequested: true,
        currentAccountStatus: true,
        currentSessionExpiry: true,
        currentSessionRevocation: true,
        currentSessionIdleTimeout: true,
        currentMfaRequirement: true,
        currentPasswordChangeRequirement: true,
        currentEmailVerificationRequirement: true,
        trustedMiddlewareRequired: true,
    });
}
