import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    queryRows,
} from '../../database/query.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    createNewsletterEligibilityService,
} from '../newsletter/newsletter.eligibility.service.js';

import {
    lockNewsletterSubscriberById,
} from '../newsletter/newsletter.repository.js';

import {
    normalizeNewsletterEmail,
    normalizeNewsletterSubscriberId,
    requireNewsletterTransaction,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    lockCampaign,
} from './campaign.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function denied(reason) {
    return Object.freeze({
        eligible: false,
        reason,
        deliveryAuthorized: false,
    });
}

export function createCampaignEligibilityService({
    secret,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    const newsletter =
        createNewsletterEligibilityService({ secret });

    async function inspectCandidate(
        input,
        connection,
    ) {
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'campaignPublicId',
            'subscriberId',
        ]);

        const campaignPublicId =
            normalizeCampaignPublicId(
                input.campaignPublicId,
            );

        const subscriberId =
            normalizeNewsletterSubscriberId(
                input.subscriberId,
            );

        // Nonlocking identity discovery only.
        // The recipient must be revalidated after locking.
        const identities = await queryRows(
            `
            SELECT email
            FROM newsletter_subscribers
            WHERE id = ?
            LIMIT 1
            `,
            [subscriberId],
            connection,
        );

        if (identities.length !== 1) {
            return denied('subscriber_unavailable');
        }

        const email = normalizeNewsletterEmail(
            identities[0].email,
        );

        // Fingerprint lock precedes campaign and subscriber
        // locks. Callers must not acquire those locks first.
        await fingerprints.fingerprintVerifiedRecipient({
            channel: 'email',
            recipient: email,
        }, connection);

        const campaign = await lockCampaign(
            campaignPublicId,
            connection,
        );

        if (
            !campaign ||
            campaign.channel !== 'email' ||
            !['scheduled', 'processing'].includes(
                campaign.status,
            )
        ) {
            return denied('campaign_unavailable');
        }

        const subscriber =
            await lockNewsletterSubscriberById(
                subscriberId,
                connection,
            );

        if (
            !subscriber ||
            subscriber.email !== email
        ) {
            return denied('subscriber_identity_changed');
        }

        const eligibility =
            await newsletter.verifyRecipientEligibility({
                email,
                operation: 'campaign',
            }, connection);

        if (eligibility.allowed !== true) {
            return denied(eligibility.reason);
        }

        const existing = await queryRows(
            `
            SELECT
                public_id,
                status
            FROM campaign_recipients
            WHERE campaign_id = ?
              AND (
                  subscriber_id = ?
                  OR recipient = ?
              )
            LIMIT 1
            FOR UPDATE
            `,
            [
                campaign.internal_id,
                subscriberId,
                email,
            ],
            connection,
        );

        if (existing.length > 0) {
            return denied('recipient_already_enrolled');
        }

        return Object.freeze({
            eligible: true,
            reason: 'audience_candidate',
            campaignPublicId:
                campaign.public_id,
            subscriberPublicId:
                subscriber.public_id,
            deliveryAuthorized: false,
        });
    }

    async function inspectCampaignCandidate(input) {
        assertCampaignActivationAllowed();

        return withTransaction(
            (connection) =>
                inspectCandidate(input, connection),
            TRANSACTION_OPTIONS,
        );
    }

    return Object.freeze({
        inspectCampaignCandidate,
    });
}

export function getCampaignEligibilityCapabilities() {
    return Object.freeze({
        persistentRecipientIdentity: true,
        confirmedSubscriptionRequired: true,
        consentRevalidation: true,
        suppressionRevalidation: true,
        campaignStateValidation: true,
        existingRecipientDetection: true,
        recipientEnrollmentImplemented: false,
        protectedMessageCreationImplemented: false,
        finalDispatchAuthorization: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
