import {
    normalizeConsentOwner,
} from './consent.policy.js';

import {
    resolveNotificationOwner,
} from '../../modules/notifications/notification.service.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

/**
 * Internal policy.
 *
 * auth must originate from the authenticated session middleware.
 * This function does not authenticate raw HTTP input.
 */
export function resolveOwnConsentOwner(auth) {
    const identity = resolveNotificationOwner(auth);

    if (
        identity.actorType !== 'admin' &&
        identity.actorType !== 'client'
    ) {
        throw new AuthorizationError();
    }

    return normalizeConsentOwner({
        ownerType: identity.actorType,
        ownerId: identity.actorId,
    });
}

export function assertOwnConsentOwner(auth, requestedOwner) {
    const authenticatedOwner = resolveOwnConsentOwner(auth);

    const owner = normalizeConsentOwner(
        requestedOwner,
    );

    if (
        owner.ownerType !== authenticatedOwner.ownerType ||
        owner.ownerId !== authenticatedOwner.ownerId
    ) {
        throw new AuthorizationError();
    }

    return authenticatedOwner;
}

export function getConsentAuthorizationCapabilities() {
    return Object.freeze({
        administratorSelfServicePolicy: true,
        clientSelfServicePolicy: true,
        crossAccountConsentAllowed: false,
        subscriberMutationAllowed: false,
        authenticatedMutationEnabled: false,
        transactionSessionRevalidationReady: false,
    });
}
