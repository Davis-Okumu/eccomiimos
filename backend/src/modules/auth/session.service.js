import { config } from '../../config/env.js';

import {
    AuthenticationError,
    AuthorizationError,
} from '../../errors/index.js';

import { hashToken } from '../../utils/token.utils.js';

import {
    findActiveSession,
    touchSession,
} from './session.repository.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

export async function resolveSession(actorType, token) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid identity interface.');
    }

    if (
        typeof token !== 'string' ||
        !/^[A-Za-z0-9_-]{32,256}$/.test(token)
    ) {
        throw new AuthenticationError();
    }

    const tokenHash = hashToken(
        token,
        config.security.sessionTokenPepper,
    );

    const idleSeconds =
        config.auth[actorType].idleSeconds;

    const initialSession = await findActiveSession(
        actorType,
        tokenHash,
        idleSeconds,
    );

    if (!initialSession) {
        throw new AuthenticationError();
    }

    const touched = await touchSession(
        actorType,
        initialSession.session_id,
        tokenHash,
        idleSeconds,
    );

    if (touched.affectedRows !== 1) {
        throw new AuthenticationError();
    }

    const permissions = await listEffectivePermissions(
        actorType,
        initialSession.actor_id,
    );

    // Revalidate after permission resolution so that
    // concurrent credential rotation or revocation
    // cannot silently preserve an outdated session.

    const session = await findActiveSession(
        actorType,
        tokenHash,
        idleSeconds,
    );

    if (
        !session ||
        String(session.session_id) !==
            String(initialSession.session_id) ||
        String(session.actor_id) !==
            String(initialSession.actor_id)
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType,
        actorId: String(session.actor_id),
        actorPublicId: session.actor_public_id,
        sessionId: String(session.session_id),
        sessionPublicId: session.session_public_id,
        csrfTokenHash: session.csrf_token_hash,
        mfaVerified: session.mfa_verified_at !== null,
        mfaRequired: Boolean(session.mfa_required),
        emailVerified: session.email_verified_at !== null,
        mustChangePassword:
            Boolean(session.must_change_password),
        permissions: Object.freeze(
            permissions.map((permission) =>
                Object.freeze({ ...permission }),
            ),
        ),
    });
}

export function requireFullyAuthenticated(req, res, next) {
    const auth = req.auth;

    if (!auth?.sessionId) {
        return next(new AuthenticationError());
    }

    const mfaRequired = auth.mfaRequired ||
        (
            auth.actorType === 'admin' &&
            config.auth.admin.mfaRequired
        );

    if (
        auth.mustChangePassword ||
        (mfaRequired && !auth.mfaVerified) ||
        (
            auth.actorType === 'client' &&
            config.auth.client.emailVerificationRequired &&
            !auth.emailVerified
        )
    ) {
        return next(new AuthorizationError());
    }

    return next();
}