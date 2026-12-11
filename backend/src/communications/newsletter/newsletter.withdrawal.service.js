import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    persistRecipientSuppression,
} from '../suppressions/suppression.repository.js';

import {
    normalizeNewsletterEmail,
    normalizeNewsletterSubscriberId,
    requireNewsletterTransaction,
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

import {
    lockNewsletterSubscriberById,
} from './newsletter.repository.js';

import {
    findLatestNewsletterConsent,
} from './newsletter.consent.repository.js';

export function createNewsletterWithdrawalService({
    secret,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    async function recordRecipientWithdrawal(
        input,
        connection,
    ) {
        assertNewsletterActivationAllowed();
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'email',
            'subscriberId',
            'purpose',
        ]);

        if (input.purpose !== 'newsletter') {
            throw new TypeError(
                'Invalid newsletter withdrawal purpose.',
            );
        }

        const email = normalizeNewsletterEmail(
            input.email,
        );

        const subscriberId =
            normalizeNewsletterSubscriberId(
                input.subscriberId,
            );

        const identity =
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
            subscriber.status !== 'unsubscribed' ||
            subscriber.unsubscribed_at == null
        ) {
            throw new Error(
                'Verified newsletter withdrawal required.',
            );
        }

        const consent = await findLatestNewsletterConsent(
            subscriberId,
            connection,
        );

        if (consent.decision !== 'opted_out') {
            throw new Error(
                'Newsletter withdrawal consent unavailable.',
            );
        }

        // Only a trusted token-consumption coordinator may
        // invoke this operation after recording withdrawal.
        const suppression =
            await persistRecipientSuppression({
                channel: 'email',
                fingerprint: identity.fingerprint,
                fingerprintVersion:
                    identity.fingerprintVersion,
                scope: 'marketing',
                reason: 'unsubscribe',
                source: 'recipient_request',
            }, connection);

        if (suppression.suppressed !== true) {
            throw new Error(
                'Newsletter suppression persistence failed.',
            );
        }

        return Object.freeze({
            recorded: true,
            scope: 'marketing',
            deliveryAuthorized: false,
        });
    }

    return Object.freeze({
        recordRecipientWithdrawal,
    });
}
