import {
    queryRows,
} from '../../database/query.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    createNewsletterEligibilityService,
} from '../newsletter/newsletter.eligibility.service.js';

import {
    createNewsletterProtectionService,
} from '../newsletter/newsletter.protection.service.js';

import {
    lockNewsletterSubscriberById,
} from '../newsletter/newsletter.repository.js';

import {
    hashNewsletterToken,
} from '../newsletter/newsletter.token.service.js';

import {
    normalizeNewsletterEmail,
    requireNewsletterTransaction,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    normalizeCampaignAudience,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    lockCampaign,
} from './campaign.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function decision(eligible, reason) {
    return Object.freeze({
        eligible,
        reason,
        deliveryAuthorized: false,
    });
}

export function createCampaignDispatchEligibilityService({
    secret,
    encryptionKey,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    const newsletter =
        createNewsletterEligibilityService({ secret });

    const protection =
        createNewsletterProtectionService({
            encryptionKey,
        });

    async function inspectLockedDelivery(
        input,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'outboxPublicId',
            'leaseToken',
            'leaseVersion',
        ]);

        const publicId =
            normalizeCampaignPublicId(
                input.outboxPublicId,
            );

        const leaseToken =
            normalizeCampaignPublicId(
                input.leaseToken,
            );

        if (
            typeof input.leaseVersion !== 'string' ||
            !/^[1-9][0-9]{0,19}$/.test(input.leaseVersion) ||
            BigInt(input.leaseVersion) >
                18446744073709551615n
        ) {
            throw new TypeError(
                'Invalid delivery lease version.',
            );
        }

        // Discover identity without taking row locks.
        const candidates = await queryRows(
            `
            SELECT
                CAST(o.subscriber_id AS CHAR)
                    AS subscriber_id,
                c.public_id AS campaign_public_id,
                n.email
            FROM newsletter_delivery_outbox AS o
            INNER JOIN communication_campaign_snapshots AS s
                ON s.id = o.campaign_snapshot_id
            INNER JOIN communication_campaigns AS c
                ON c.id = s.campaign_id
            INNER JOIN newsletter_subscribers AS n
                ON n.id = o.subscriber_id
            WHERE o.public_id = ?
              AND o.purpose = 'campaign'
            LIMIT 1
            `,
            [publicId],
            connection,
        );

        if (candidates.length !== 1) {
            return decision(
                false,
                'delivery_unavailable',
            );
        }

        const candidate = candidates[0];

        const email =
            normalizeNewsletterEmail(candidate.email);

        // Required lock order:
        // fingerprint -> campaign -> subscriber -> outbox.
        const identity =
            await fingerprints.fingerprintVerifiedRecipient({
                channel: 'email',
                recipient: email,
            }, connection);

        const campaign = await lockCampaign(
            candidate.campaign_public_id,
            connection,
        );

        if (
            !campaign ||
            campaign.channel !== 'email' ||
            !['scheduled', 'processing'].includes(
                campaign.status,
            )
        ) {
            return decision(
                false,
                'campaign_unavailable',
            );
        }

        normalizeCampaignAudience(
            typeof campaign.audience_filters === 'string'
                ? JSON.parse(campaign.audience_filters)
                : campaign.audience_filters,
        );

        const subscriber =
            await lockNewsletterSubscriberById(
                candidate.subscriber_id,
                connection,
            );

        if (
            !subscriber ||
            subscriber.email !== email ||
            subscriber.status !== 'confirmed' ||
            subscriber.confirmed_at == null ||
            subscriber.unsubscribed_at !== null
        ) {
            return decision(
                false,
                'subscriber_ineligible',
            );
        }

        const eligibility =
            await newsletter.verifyRecipientEligibility({
                email,
                operation: 'campaign',
            }, connection);

        if (eligibility?.allowed !== true) {
            return decision(
                false,
                'recipient_ineligible',
            );
        }

        const consent = await queryRows(
            `
            SELECT decision
            FROM communication_recipient_consents
            WHERE channel = 'email'
              AND purpose = 'newsletter'
              AND recipient_fingerprint = ?
              AND fingerprint_version = ?
            ORDER BY occurred_at DESC, id DESC
            LIMIT 1
            `,
            [
                identity.fingerprint,
                identity.fingerprintVersion,
            ],
            connection,
        );

        if (consent[0]?.decision === 'opted_out') {
            return decision(
                false,
                'recipient_consent_withdrawn',
            );
        }

        const deliveries = await queryRows(
            `
            SELECT
                o.public_id,
                o.recipient_fingerprint,
                o.fingerprint_version,
                o.encrypted_payload,
                s.public_id AS snapshot_public_id,
                s.content_hash
            FROM newsletter_delivery_outbox AS o
            INNER JOIN communication_campaign_snapshots AS s
                ON s.id = o.campaign_snapshot_id
            INNER JOIN communication_campaigns AS c
                ON c.id = s.campaign_id
               AND c.template_id = s.template_id
            INNER JOIN communication_campaign_enrollments AS e
                ON e.outbox_id = o.id
               AND e.subscriber_id = o.subscriber_id
               AND e.campaign_snapshot_id =
                   o.campaign_snapshot_id
               AND e.recipient_fingerprint =
                   o.recipient_fingerprint
               AND e.fingerprint_version =
                   o.fingerprint_version
            INNER JOIN newsletter_subscribers AS n
                ON n.id = o.subscriber_id
            WHERE o.public_id = ?
              AND o.subscriber_id = ?
              AND c.id = ?
              AND o.purpose = 'campaign'
              AND o.status = 'leased'
              AND o.lease_token = ?
              AND o.lease_version = ?
              AND o.lease_expires_at > UTC_TIMESTAMP(6)
              AND o.available_at <= UTC_TIMESTAMP(6)
              AND o.expires_at > UTC_TIMESTAMP(6)
              AND c.scheduled_at <= UTC_TIMESTAMP(6)
              AND c.status IN ('scheduled', 'processing')
              AND n.status = 'confirmed'
              AND n.consented_at IS NOT NULL
              AND n.confirmed_at IS NOT NULL
              AND n.unsubscribed_at IS NULL
            LIMIT 1
            FOR UPDATE
            `,
            [
                publicId,
                candidate.subscriber_id,
                campaign.internal_id,
                leaseToken,
                input.leaseVersion,
            ],
            connection,
        );

        if (deliveries.length !== 1) {
            return decision(
                false,
                'delivery_lease_invalid',
            );
        }

        const delivery = deliveries[0];

        if (
            delivery.recipient_fingerprint !==
                identity.fingerprint ||
            Number(delivery.fingerprint_version) !==
                identity.fingerprintVersion
        ) {
            return decision(
                false,
                'recipient_identity_changed',
            );
        }

        const payload = protection.open({
            publicId,
            subscriberPublicId: subscriber.public_id,
            purpose: 'campaign',
        }, delivery.encrypted_payload);

        if (
            !payload ||
            payload.version !== 1 ||
            payload.purpose !== 'campaign' ||
            payload.recipient !== email ||
            payload.campaignPublicId !== campaign.public_id ||
            payload.snapshotPublicId !==
                delivery.snapshot_public_id ||
            payload.contentHash !== delivery.content_hash
        ) {
            return decision(
                false,
                'protected_payload_mismatch',
            );
        }

        const unsubscribeHash = hashNewsletterToken(
            payload.unsubscribeToken,
            'unsubscribe',
        );

        const tokens = await queryRows(
            `
            SELECT public_id
            FROM newsletter_tokens
            WHERE subscriber_id = ?
              AND purpose = 'unsubscribe'
              AND token_hash = ?
              AND consumed_at IS NULL
              AND invalidated_at IS NULL
              AND expires_at > UTC_TIMESTAMP(6)
            LIMIT 1
            FOR UPDATE
            `,
            [
                candidate.subscriber_id,
                unsubscribeHash,
            ],
            connection,
        );

        if (tokens.length !== 1) {
            return decision(
                false,
                'unsubscribe_token_unavailable',
            );
        }

        // Inspection is not authorization to send.
        // The dispatch transition must eventually occur
        // within the same protected transaction.
        return decision(
            true,
            'recipient_eligibility_verified',
        );
    }

    async function inspectDelivery(input) {
        assertCampaignActivationAllowed();

        return withTransaction(
            (connection) =>
                inspectLockedDelivery(
                    input,
                    connection,
                ),
            TRANSACTION_OPTIONS,
        );
    }

    return Object.freeze({
        inspectLockedDelivery,
        inspectDelivery,
    });
}

export function getCampaignDispatchEligibilityCapabilities() {
    return Object.freeze({
        persistentFingerprintVerification: true,
        confirmedSubscriberVerification: true,
        consentWithdrawalVerification: true,
        suppressionVerification: true,
        campaignStatusVerification: true,
        scheduleVerification: true,
        leaseTokenVerification: true,
        leaseVersionVerification: true,
        deliveryExpiryVerification: true,
        enrollmentRelationshipVerification: true,
        protectedPayloadVerification: true,
        snapshotContentDecryptionIntegrated: false,
        unsubscribeTokenVerification: true,
        unsubscribeLinkVerification: false,
        atomicDispatchTransition: false,
        providerDispatchEnabled: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
}