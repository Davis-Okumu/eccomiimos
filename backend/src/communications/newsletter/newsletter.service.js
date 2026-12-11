import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    normalizeNewsletterSubscription,
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

import {
    createNewsletterToken,
    hashNewsletterToken,
} from './newsletter.token.service.js';

import {
    persistPendingNewsletterSubscriber,
    persistNewsletterToken,
    lockNewsletterToken,
    consumeNewsletterToken,
    confirmNewsletterSubscriber,
    unsubscribeNewsletterSubscriber,
} from './newsletter.repository.js';

import {
    appendNewsletterConsentEvent,
} from './newsletter.consent.repository.js';

import {
    NEWSLETTER_TOKEN_PURPOSE,
} from './newsletter.constants.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    createNewsletterEligibilityService,
} from './newsletter.eligibility.service.js';

import {
    createNewsletterWithdrawalService,
} from './newsletter.withdrawal.service.js';

import {
    createNewsletterDeliveryService,
} from './newsletter.delivery.service.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const GENERIC_RESPONSE = Object.freeze({
    accepted: true,
});

export function createNewsletterService({
    secret,
    encryptionKey,
}) {
    const {
        prepareConfirmationDelivery,
    } = createNewsletterDeliveryService({
        secret,
        encryptionKey,
    });

    const {
        recordRecipientWithdrawal,
    } = createNewsletterWithdrawalService({ secret });

    const fingerprints =
        createPersistentFingerprintService({ secret });

    const {
        verifyRecipientEligibility,
    } = createNewsletterEligibilityService({ secret });

    async function acquireFingerprintLock(connection) {
        const identity =
            await fingerprints.assertRegisteredKey(connection);

        if (
            identity?.verified !== true ||
            identity.fingerprintVersion !== 1
        ) {
            throw new Error(
                'Newsletter fingerprint identity unavailable.',
            );
        }
    }

    if (
        typeof verifyRecipientEligibility !== 'function' ||
        typeof prepareConfirmationDelivery !== 'function' ||
        typeof recordRecipientWithdrawal !== 'function'
    ) {
        throw new TypeError(
            'Trusted newsletter integration dependencies required.',
        );
    }

    async function subscribe(input) {
        assertNewsletterActivationAllowed();

        const normalized =
            normalizeNewsletterSubscription(input);

        return withTransaction(
            async (connection) => {
                await acquireFingerprintLock(connection);

                const eligibility =
                    await verifyRecipientEligibility({
                        email: normalized.email,
                        operation: 'subscribe',
                    }, connection);

                if (eligibility?.allowed !== true) {
                    return GENERIC_RESPONSE;
                }

                const subscriber =
                    await persistPendingNewsletterSubscriber(
                        normalized,
                        connection,
                    );

                if (subscriber.status !== 'pending') {
                    return GENERIC_RESPONSE;
                }

                const token = createNewsletterToken(
                    NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION,
                );

                const stored = await persistNewsletterToken({
                    subscriberId: subscriber.internal_id,
                    purpose: token.purpose,
                    tokenHash: token.tokenHash,
                }, connection);

                if (stored.created !== true) {
                    return GENERIC_RESPONSE;
                }

                // This dependency must prepare a protected
                // durable delivery record, not call a provider.
                const prepared =
                    await prepareConfirmationDelivery({
                        subscriberPublicId:
                            subscriber.public_id,
                        email: normalized.email,
                        rawToken: token.rawToken,
                    }, connection);

                if (prepared?.prepared !== true) {
                    throw new Error(
                        'Confirmation delivery preparation failed.',
                    );
                }

                return GENERIC_RESPONSE;
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function confirm(rawToken) {
        assertNewsletterActivationAllowed();

        const purpose =
            NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION;

        const tokenHash = hashNewsletterToken(
            rawToken,
            purpose,
        );

        return withTransaction(
            async (connection) => {
                await acquireFingerprintLock(connection);

                const current = await lockNewsletterToken({
                    purpose,
                    tokenHash,
                }, connection);

                if (
                    !current ||
                    current.subscriber.status !== 'pending'
                ) {
                    return GENERIC_RESPONSE;
                }

                const eligibility =
                    await verifyRecipientEligibility({
                        email: current.subscriber.email,
                        operation: 'confirm',
                    }, connection);

                if (eligibility?.allowed !== true) {
                    return GENERIC_RESPONSE;
                }

                const subscriberId =
                    current.subscriber.internal_id;

                await consumeNewsletterToken({
                    subscriberId,
                    purpose,
                    tokenPublicId: current.tokenPublicId,
                }, connection);

                await confirmNewsletterSubscriber(
                    subscriberId,
                    connection,
                );

                await appendNewsletterConsentEvent({
                    subscriberId,
                    decision: 'opted_in',
                }, connection);

                return GENERIC_RESPONSE;
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function unsubscribe(rawToken) {
        assertNewsletterActivationAllowed();

        const purpose =
            NEWSLETTER_TOKEN_PURPOSE.UNSUBSCRIBE;

        const tokenHash = hashNewsletterToken(
            rawToken,
            purpose,
        );

        return withTransaction(
            async (connection) => {
                await acquireFingerprintLock(connection);

                const current = await lockNewsletterToken({
                    purpose,
                    tokenHash,
                }, connection);

                if (
                    !current ||
                    current.subscriber.status !== 'confirmed'
                ) {
                    return GENERIC_RESPONSE;
                }

                const subscriberId =
                    current.subscriber.internal_id;

                await consumeNewsletterToken({
                    subscriberId,
                    purpose,
                    tokenPublicId: current.tokenPublicId,
                }, connection);

                await unsubscribeNewsletterSubscriber(
                    subscriberId,
                    connection,
                );

                await appendNewsletterConsentEvent({
                    subscriberId,
                    decision: 'opted_out',
                }, connection);

                const withdrawal =
                    await recordRecipientWithdrawal({
                        email: current.subscriber.email,
                        subscriberId,
                        purpose: 'newsletter',
                    }, connection);

                if (withdrawal?.recorded !== true) {
                    throw new Error(
                        'Recipient withdrawal persistence failed.',
                    );
                }

                return GENERIC_RESPONSE;
            },
            TRANSACTION_OPTIONS,
        );
    }

    return Object.freeze({
        subscribe,
        confirm,
        unsubscribe,
    });
}

export function getNewsletterCapabilities() {
    return Object.freeze({
        explicitConsentRequired: true,
        doubleOptInPrepared: true,
        genericSubscriptionResponse: true,
        tokenHashPersistencePrepared: true,
        confirmationCooldownPrepared: true,
        transactionalConsentHistoryPrepared: true,
        unsubscribePrepared: true,
        protectedDeliveryDependencyRequired: false,
        concreteProtectedConfirmationIntegrated: true,
        protectedUnsubscribePreparationAvailable: true,
        finalDispatchEligibilityImplemented: false,
        recipientEligibilityDependencyRequired: false,
        concreteRecipientEligibilityIntegrated: true,
        persistentFingerprintLockOrderingPrepared: true,
        recipientWithdrawalDependencyRequired: false,
        concreteRecipientWithdrawalIntegrated: true,
        transactionalWithdrawalSuppressionPrepared: true,
        automaticResubscription: false,
        administratorForcedConfirmation: false,
        publicRoutesMounted: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
