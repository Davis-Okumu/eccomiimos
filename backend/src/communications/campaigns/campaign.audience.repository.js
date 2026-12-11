import {
    queryRows,
} from '../../database/query.js';

import {
    requireNewsletterTransaction,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignDatabaseId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    CAMPAIGN_LIMITS,
} from './campaign.constants.js';

export async function listCampaignAudienceCandidates(
    input,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    const afterId =
        input.afterId == null
            ? '0'
            : normalizeCampaignDatabaseId(input.afterId);

    const limit =
        input.limit ?? CAMPAIGN_LIMITS.defaultAudienceBatchSize;

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > CAMPAIGN_LIMITS.maximumAudienceBatchSize
    ) {
        throw new TypeError('Invalid campaign audience batch size.');
    }

    const rows = await queryRows(
        `
        SELECT
            CAST(s.id AS CHAR) AS subscriber_id,
            s.public_id
        FROM newsletter_subscribers AS s
        WHERE s.id > ?
          AND s.status = 'confirmed'
          AND s.confirmed_at IS NOT NULL
          AND s.consented_at IS NOT NULL
          AND s.unsubscribed_at IS NULL
          AND (
              SELECT h.decision
              FROM communication_consent_history AS h
              WHERE h.subscriber_id = s.id
                AND h.channel = 'email'
                AND h.purpose = 'newsletter'
              ORDER BY h.occurred_at DESC, h.id DESC
              LIMIT 1
          ) = 'opted_in'
        ORDER BY s.id
        LIMIT ?
        `,
        [afterId, limit + 1],
        connection,
    );

    const hasMore = rows.length > limit;

    const items = rows.slice(0, limit).map(
        (row) => Object.freeze({
            subscriberId: row.subscriber_id,
            subscriberPublicId: row.public_id,
        }),
    );

    return Object.freeze({
        items: Object.freeze(items),
        hasMore,
        nextCursor:
            hasMore
                ? items.at(-1).subscriberId
                : null,
        deliveryAuthorized: false,
    });
}

export async function enrollCampaignRecipient() {
    // Enrollment requires authoritative consent, suppression,
    // protected recipient storage and campaign locking.
    assertCampaignActivationAllowed();
}

export function getCampaignAudienceCapabilities() {
    return Object.freeze({
        confirmedSubscriberSelectionPrepared: true,
        explicitConsentHistoryRequired: true,
        boundedAudiencePagination: true,
        rawEmailProjection: false,
        recipientEnrollmentImplemented: false,
        finalSuppressionVerificationImplemented: false,
        automaticDelivery: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
