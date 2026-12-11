import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    queryRows,
} from '../../database/query.js';

import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    normalizeCampaignPublicId,
    normalizeCampaignDatabaseId,
    normalizeCampaignAudience,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    CAMPAIGN_LIMITS,
} from './campaign.constants.js';

import {
    listCampaignAudienceCandidates,
} from './campaign.audience.repository.js';

import {
    createCampaignPersistenceService,
} from './campaign.persistence.service.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function normalizeBatch(input) {
    assertPlainRecord(input, [
        'campaignPublicId',
        'afterId',
        'limit',
    ]);

    const limit =
        input.limit ??
        CAMPAIGN_LIMITS.defaultAudienceBatchSize;

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > CAMPAIGN_LIMITS.maximumAudienceBatchSize
    ) {
        throw new TypeError(
            'Invalid campaign audience batch size.',
        );
    }

    return Object.freeze({
        campaignPublicId:
            normalizeCampaignPublicId(
                input.campaignPublicId,
            ),
        afterId:
            input.afterId == null
                ? null
                : normalizeCampaignDatabaseId(
                    input.afterId,
                ),
        limit,
    });
}

export function createCampaignAudienceService({
    secret,
    encryptionKey,
}) {
    const persistence =
        createCampaignPersistenceService({
            secret,
            encryptionKey,
        });

    async function inspectBatch(input) {
        return withTransaction(
            async (connection) => {
                const campaigns = await queryRows(
                    `
                    SELECT
                        c.public_id,
                        c.status,
                        c.channel,
                        c.audience_filters,
                        s.public_id AS snapshot_public_id
                    FROM communication_campaigns AS c
                    INNER JOIN communication_campaign_snapshots AS s
                        ON s.campaign_id = c.id
                       AND s.template_id = c.template_id
                    WHERE c.public_id = ?
                      AND c.channel = 'email'
                      AND c.status IN (
                          'scheduled',
                          'processing'
                      )
                      AND c.scheduled_at IS NOT NULL
                      AND DATE_ADD(
                          c.scheduled_at,
                          INTERVAL 7 DAY
                      ) > UTC_TIMESTAMP(6)
                    LIMIT 1
                    `,
                    [input.campaignPublicId],
                    connection,
                );

                if (campaigns.length !== 1) {
                    return null;
                }

                const campaign = campaigns[0];

                normalizeCampaignAudience(
                    typeof campaign.audience_filters === 'string'
                        ? JSON.parse(campaign.audience_filters)
                        : campaign.audience_filters,
                );

                return listCampaignAudienceCandidates({
                    afterId: input.afterId,
                    limit: input.limit,
                }, connection);
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function processAudienceBatch(input) {
        assertCampaignActivationAllowed();

        const normalized = normalizeBatch(input);
        const batch = await inspectBatch(normalized);

        if (!batch) {
            return Object.freeze({
                processed: false,
                reason: 'campaign_unavailable',
                inspectedCount: 0,
                enrolledCount: 0,
                excludedCount: 0,
                nextCursor: normalized.afterId,
                hasMore: false,
                deliveryAuthorized: false,
            });
        }

        let enrolledCount = 0;
        let excludedCount = 0;
        let inspectedCount = 0;
        let lastProcessedId = normalized.afterId;

        const exclusions = Object.create(null);

        for (const candidate of batch.items) {
            const result =
                await persistence.enrollCampaignRecipient({
                    campaignPublicId:
                        normalized.campaignPublicId,
                    subscriberId:
                        candidate.subscriberId,
                });

            if (result?.deliveryAuthorized !== false) {
                throw new Error(
                    'Unexpected campaign enrollment result.',
                );
            }

            if (
                result.enrolled === false &&
                result.reason === 'campaign_unavailable'
            ) {
                return Object.freeze({
                    processed: false,
                    reason: 'campaign_unavailable',
                    inspectedCount,
                    enrolledCount,
                    excludedCount,
                    nextCursor: lastProcessedId,
                    hasMore: true,
                    deliveryAuthorized: false,
                });
            }

            if (result.enrolled === true) {
                enrolledCount += 1;
            } else if (result.enrolled === false) {
                const reason =
                    typeof result.reason === 'string' &&
                    /^[a-z_]{1,80}$/.test(result.reason)
                        ? result.reason
                        : 'recipient_excluded';

                exclusions[reason] =
                    (exclusions[reason] ?? 0) + 1;

                excludedCount += 1;
            } else {
                throw new Error(
                    'Invalid campaign enrollment outcome.',
                );
            }

            inspectedCount += 1;
            lastProcessedId = candidate.subscriberId;
        }

        return Object.freeze({
            processed: true,
            inspectedCount,
            enrolledCount,
            excludedCount,
            exclusions: Object.freeze(exclusions),
            nextCursor: lastProcessedId,
            hasMore: batch.hasMore === true,
            deliveryAuthorized: false,
        });
    }

    return Object.freeze({
        processAudienceBatch,
    });
}

export function getCampaignAudienceCapabilities() {
    return Object.freeze({
        boundedAudienceBatches: true,
        cursorBasedSelection: true,
        perRecipientTransaction: true,
        duplicateEnrollmentProtection: true,
        campaignCancellationRevalidation: true,
        plaintextRecipientProjection: false,
        persistentCursorImplemented: false,
        automaticAudienceProcessing: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
}