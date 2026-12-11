import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    normalizeNewsletterEmail,
    normalizeNewsletterSubscriberId,
    requireNewsletterTransaction,
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

import {
    lockNewsletterSubscriberById,
    persistNewsletterToken,
} from './newsletter.repository.js';

import {
    createNewsletterToken,
} from './newsletter.token.service.js';

import {
    NEWSLETTER_TOKEN_PURPOSE,
} from './newsletter.constants.js';

import {
    findLatestNewsletterConsent,
} from './newsletter.consent.repository.js';

export function createNewsletterUnsubscribeService({
    secret,
    prepareProtectedTokenDelivery,
}) {
    if (
        typeof prepareProtectedTokenDelivery !== 'function'
    ) {
        throw new TypeError(
            'Protected unsubscribe delivery dependency required.',
        );
    }

    const fingerprints =
        createPersistentFingerprintService({ secret });

    async function prepareUnsubscribeToken(
        input,
        connection,
    ) {
        assertNewsletterActivationAllowed();
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'subscriberId',
            'email',
        ]);

        const subscriberId =
            normalizeNewsletterSubscriberId(
                input.subscriberId,
            );

        const email = normalizeNewsletterEmail(
            input.email,
        );

        await fingerprints.fingerprintVerifiedRecipient({
            channel: 'email',
            recipient: email,
        }, connection);

        const subscriber =
            await lockNewsletterSubscriberById(
                subscriberId,
                connection,
            );

        if (
            !subscriber ||
            subscriber.email !== email ||
            subscriber.status !== 'confirmed' ||
            subscriber.confirmed_at == null ||
            subscriber.unsubscribed_at != null
        ) {
            throw new Error(
                'Confirmed subscriber required.',
            );
        }

        const consent = await findLatestNewsletterConsent(
            subscriberId,
            connection,
        );

        if (consent.affirmative !== true) {
            throw new Error(
                'Affirmative newsletter consent required.',
            );
        }

        const token = createNewsletterToken(
            NEWSLETTER_TOKEN_PURPOSE.UNSUBSCRIBE,
        );

        const stored = await persistNewsletterToken({
            subscriberId,
            purpose: token.purpose,
            tokenHash: token.tokenHash,
        }, connection);

        if (stored.created !== true) {
            throw new Error(
                'Unsubscribe token persistence failed.',
            );
        }

        // The raw token must remain inside a protected
        // message preparation boundary.
        // This dependency must not send provider requests.
        const prepared =
            await prepareProtectedTokenDelivery({
                subscriberPublicId:
                    subscriber.public_id,
                email,
                rawToken: token.rawToken,
                purpose: token.purpose,
            }, connection);

        if (prepared?.prepared !== true) {
            throw new Error(
                'Protected unsubscribe preparation failed.',
            );
        }

        return Object.freeze({
            prepared: true,
            tokenPublicId: stored.publicId,
            deliveryAuthorized: false,
        });
    }

    return Object.freeze({
        prepareUnsubscribeToken,
    });
}
