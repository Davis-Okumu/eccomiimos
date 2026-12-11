import {
    createNewsletterOutboxRepository,
} from './newsletter.outbox.repository.js';

import {
    createNewsletterUnsubscribeService,
} from './newsletter.unsubscribe.service.js';

import {
    createNewsletterEligibilityService,
} from './newsletter.eligibility.service.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    assertNewsletterActivationAllowed,
    requireNewsletterTransaction,
    normalizeNewsletterEmail,
} from './newsletter.policy.js';

import {
    NEWSLETTER_TOKEN_PURPOSE,
} from './newsletter.constants.js';

export function createNewsletterDeliveryService({
    secret,
    encryptionKey,
}) {
    const outbox = createNewsletterOutboxRepository({
        secret,
        encryptionKey,
    });

    const fingerprints =
        createPersistentFingerprintService({ secret });

    const eligibility =
        createNewsletterEligibilityService({ secret });

    async function prepareConfirmationDelivery(
        input,
        connection,
    ) {
        assertNewsletterActivationAllowed();
        requireNewsletterTransaction(connection);

        await fingerprints.assertRegisteredKey(connection);

        const email = normalizeNewsletterEmail(input.email);

        const decision =
            await eligibility.verifyRecipientEligibility({
                email,
                operation: 'confirm',
            }, connection);

        if (decision?.allowed !== true) {
            throw new Error(
                'Confirmation recipient is not eligible.',
            );
        }

        const prepared = await outbox.prepareTokenDelivery({
            subscriberPublicId: input.subscriberPublicId,
            email,
            rawToken: input.rawToken,
            purpose: NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION,
        }, connection);

        if (
            prepared?.prepared !== true ||
            prepared.deliveryAuthorized !== false
        ) {
            throw new Error(
                'Protected confirmation preparation failed.',
            );
        }

        return Object.freeze({
            prepared: true,
            publicId: prepared.publicId,
            deliveryAuthorized: false,
        });
    }

    async function prepareProtectedTokenDelivery(
        input,
        connection,
    ) {
        assertNewsletterActivationAllowed();
        requireNewsletterTransaction(connection);

        await fingerprints.assertRegisteredKey(connection);

        if (
            input.purpose !==
                NEWSLETTER_TOKEN_PURPOSE.UNSUBSCRIBE
        ) {
            throw new TypeError(
                'Invalid unsubscribe delivery purpose.',
            );
        }

        const prepared = await outbox.prepareTokenDelivery({
            subscriberPublicId: input.subscriberPublicId,
            email: normalizeNewsletterEmail(input.email),
            rawToken: input.rawToken,
            purpose: NEWSLETTER_TOKEN_PURPOSE.UNSUBSCRIBE,
        }, connection);

        if (
            prepared?.prepared !== true ||
            prepared.deliveryAuthorized !== false
        ) {
            throw new Error(
                'Protected unsubscribe preparation failed.',
            );
        }

        return Object.freeze({
            prepared: true,
            publicId: prepared.publicId,
            deliveryAuthorized: false,
        });
    }

    const unsubscribe =
        createNewsletterUnsubscribeService({
            secret,
            prepareProtectedTokenDelivery,
        });

    async function prepareUnsubscribeToken(
        input,
        connection,
    ) {
        assertNewsletterActivationAllowed();
        requireNewsletterTransaction(connection);

        await fingerprints.assertRegisteredKey(connection);

        return unsubscribe.prepareUnsubscribeToken(
            input,
            connection,
        );
    }

    return Object.freeze({
        prepareConfirmationDelivery,
        prepareUnsubscribeToken,
    });
}

export function getNewsletterDeliveryCapabilities() {
    return Object.freeze({
        concreteConfirmationPreparation: true,
        concreteUnsubscribePreparation: true,
        subscriberBoundOutbox: true,
        encryptedTokenPersistence: true,
        persistentFingerprintRequired: true,
        finalDispatchEligibilityImplemented: false,
        providerDispatchImplemented: false,
        automaticDelivery: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
