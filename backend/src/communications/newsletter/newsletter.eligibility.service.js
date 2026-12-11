import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    listActiveRecipientSuppressions,
} from '../suppressions/suppression.repository.js';

import {
    normalizeNewsletterEmail,
    requireNewsletterTransaction,
} from './newsletter.policy.js';

import {
    lockNewsletterSubscriberByEmail,
} from './newsletter.repository.js';

import {
    findLatestNewsletterConsent,
} from './newsletter.consent.repository.js';

const OPERATIONS = Object.freeze([
    'subscribe',
    'confirm',
    'campaign',
]);

function result(allowed, reason) {
    return Object.freeze({
        allowed,
        reason,
        deliveryAuthorized: false,
    });
}

export function createNewsletterEligibilityService({
    secret,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    async function verifyRecipientEligibility(
        input,
        connection,
    ) {
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'email',
            'operation',
        ]);

        if (!OPERATIONS.includes(input.operation)) {
            throw new TypeError(
                'Unsupported newsletter eligibility operation.',
            );
        }

        const email = normalizeNewsletterEmail(input.email);

        // Acquire the persistent fingerprint identity lock
        // before acquiring subscriber or suppression locks.
        const identity =
            await fingerprints.fingerprintVerifiedRecipient({
                channel: 'email',
                recipient: email,
            }, connection);

        const suppressions =
            await listActiveRecipientSuppressions({
                channel: 'email',
                fingerprint: identity.fingerprint,
                fingerprintVersion:
                    identity.fingerprintVersion,
            }, connection);

        if (!Array.isArray(suppressions)) {
            throw new Error(
                'Recipient suppression state unavailable.',
            );
        }

        // Unknown suppression scopes also fail closed.
        if (suppressions.length > 0) {
            return result(
                false,
                'recipient_suppressed',
            );
        }

        const subscriber =
            await lockNewsletterSubscriberByEmail(
                email,
                connection,
            );

        if (input.operation === 'subscribe') {
            if (!subscriber) {
                return result(
                    true,
                    'subscription_candidate',
                );
            }

            return subscriber.status === 'pending'
                ? result(true, 'pending_subscription')
                : result(false, 'subscription_unavailable');
        }

        if (!subscriber) {
            return result(
                false,
                'subscriber_unavailable',
            );
        }

        if (subscriber.unsubscribed_at != null) {
            return result(
                false,
                'subscriber_withdrawn',
            );
        }

        if (input.operation === 'confirm') {
            return subscriber.status === 'pending'
                ? result(true, 'confirmation_candidate')
                : result(false, 'confirmation_unavailable');
        }

        if (
            subscriber.status !== 'confirmed' ||
            subscriber.confirmed_at == null
        ) {
            return result(
                false,
                'subscription_not_confirmed',
            );
        }

        const consent = await findLatestNewsletterConsent(
            subscriber.internal_id,
            connection,
        );

        if (consent.affirmative !== true) {
            return result(
                false,
                'affirmative_consent_unavailable',
            );
        }

        return result(
            true,
            'newsletter_eligibility_candidate',
        );
    }

    return Object.freeze({
        verifyRecipientEligibility,
    });
}

export function getNewsletterEligibilityCapabilities() {
    return Object.freeze({
        persistentFingerprintIntegration: true,
        suppressionRepositoryIntegration: true,
        confirmedSubscriptionRequired: true,
        affirmativeConsentRequired: true,
        automaticSuppressionRelease: false,
        independentDeliveryAuthorization: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
