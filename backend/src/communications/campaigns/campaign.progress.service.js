import {
    randomUUID,
} from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    lockCampaign,
} from './campaign.repository.js';

import {
    createCampaignAudienceService,
} from './campaign.audience.service.js';

const OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const PROGRESS_LEASE_SECONDS = 300;

function cursor(value) {
    if (
        typeof value !== 'string' ||
        !/^(0|[1-9][0-9]{0,19})$/.test(value) ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid audience progress cursor.',
        );
    }

    return value;
}

export function createCampaignProgressService({
    secret,
    encryptionKey,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    const audience =
        createCampaignAudienceService({
            secret,
            encryptionKey,
        });

    async function claimProgress(publicId) {
        assertCampaignActivationAllowed();

        const campaignPublicId =
            normalizeCampaignPublicId(publicId);

        return withTransaction(
            async (connection) => {
                await fingerprints.assertRegisteredKey(
                    connection,
                );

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
                    return null;
                }

                const snapshots = await queryRows(
                    `
                    SELECT
                        CAST(s.id AS CHAR) AS snapshot_id
                    FROM communication_campaign_snapshots AS s
                    INNER JOIN communication_campaigns AS c
                        ON c.id = s.campaign_id
                       AND c.template_id = s.template_id
                    WHERE c.id = ?
                      AND c.scheduled_at IS NOT NULL
                      AND DATE_ADD(
                          c.scheduled_at,
                          INTERVAL 7 DAY
                      ) > UTC_TIMESTAMP(6)
                    LIMIT 1
                    FOR UPDATE
                    `,
                    [campaign.internal_id],
                    connection,
                );

                if (snapshots.length !== 1) {
                    return null;
                }

                const snapshotId =
                    snapshots[0].snapshot_id;

                await executeMutation(
                    `
                    INSERT INTO communication_campaign_progress (
                        campaign_snapshot_id
                    )
                    VALUES (?)
                    ON DUPLICATE KEY UPDATE
                        campaign_snapshot_id =
                            campaign_snapshot_id
                    `,
                    [snapshotId],
                    connection,
                );

                const rows = await queryRows(
                    `
                    SELECT
                        CAST(last_subscriber_id AS CHAR)
                            AS last_subscriber_id,
                        CAST(lease_version AS CHAR)
                            AS lease_version
                    FROM communication_campaign_progress
                    WHERE campaign_snapshot_id = ?
                      AND (
                          status = 'pending'
                          OR (
                              status = 'processing'
                              AND lease_expires_at
                                  <= UTC_TIMESTAMP(6)
                          )
                      )
                    LIMIT 1
                    FOR UPDATE
                    `,
                    [snapshotId],
                    connection,
                );

                if (rows.length !== 1) {
                    return null;
                }

                const row = rows[0];

                const leaseToken = randomUUID();

                const leaseVersion = cursor(
                    (
                        BigInt(row.lease_version) + 1n
                    ).toString(),
                );

                const result = await executeMutation(
                    `
                    UPDATE communication_campaign_progress
                    SET
                        status = 'processing',
                        lease_token = ?,
                        lease_version = ?,
                        lease_expires_at = TIMESTAMPADD(
                            SECOND,
                            ?,
                            UTC_TIMESTAMP(6)
                        )
                    WHERE campaign_snapshot_id = ?
                      AND lease_version = ?
                    `,
                    [
                        leaseToken,
                        leaseVersion,
                        PROGRESS_LEASE_SECONDS,
                        snapshotId,
                        row.lease_version,
                    ],
                    connection,
                );

                assertNewsletterMutation(result);

                return Object.freeze({
                    campaignPublicId,
                    snapshotId,
                    leaseToken,
                    leaseVersion,
                    afterId:
                        cursor(row.last_subscriber_id),
                    deliveryAuthorized: false,
                });
            },
            OPTIONS,
        );
    }

    async function checkpoint(lease, batch) {
        return withTransaction(
            async (connection) => {
                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const campaign = await lockCampaign(
                    lease.campaignPublicId,
                    connection,
                );

                if (!campaign) {
                    throw new Error(
                        'Campaign progress owner unavailable.',
                    );
                }

                const cancelled =
                    campaign.status === 'cancelled';

                if (
                    !cancelled &&
                    !['scheduled', 'processing'].includes(
                        campaign.status,
                    )
                ) {
                    throw new Error(
                        'Campaign progress state changed.',
                    );
                }

                const nextCursor = cursor(
                    batch.nextCursor ??
                        lease.afterId,
                );

                if (
                    BigInt(nextCursor) <
                        BigInt(lease.afterId)
                ) {
                    throw new Error(
                        'Audience cursor cannot move backwards.',
                    );
                }

                if (
                    batch.processed === true &&
                    batch.hasMore === true &&
                    BigInt(nextCursor) ===
                        BigInt(lease.afterId)
                ) {
                    throw new Error(
                        'Audience batch made no cursor progress.',
                    );
                }

                const status = cancelled
                    ? 'cancelled'
                    : batch.processed === true &&
                      batch.hasMore === false
                        ? 'completed'
                        : 'pending';

                const result = await executeMutation(
                    `
                    UPDATE communication_campaign_progress AS p
                    INNER JOIN communication_campaign_snapshots AS s
                        ON s.id = p.campaign_snapshot_id
                    SET
                        p.last_subscriber_id = ?,
                        p.status = ?,
                        p.completed_batches =
                            p.completed_batches + ?,
                        p.lease_token = NULL,
                        p.lease_expires_at = NULL,
                        p.completed_at = CASE
                            WHEN ? IN (
                                'completed',
                                'cancelled'
                            )
                            THEN UTC_TIMESTAMP(6)
                            ELSE NULL
                        END
                    WHERE p.campaign_snapshot_id = ?
                      AND s.campaign_id = ?
                      AND p.status = 'processing'
                      AND p.lease_token = ?
                      AND p.lease_version = ?
                      AND p.lease_expires_at >
                          UTC_TIMESTAMP(6)
                      AND p.last_subscriber_id = ?
                    `,
                    [
                        nextCursor,
                        status,
                        batch.processed === true ? 1 : 0,
                        status,
                        lease.snapshotId,
                        campaign.internal_id,
                        lease.leaseToken,
                        lease.leaseVersion,
                        lease.afterId,
                    ],
                    connection,
                );

                assertNewsletterMutation(result);

                return Object.freeze({
                    checkpointed: true,
                    status,
                    nextCursor,
                    deliveryAuthorized: false,
                });
            },
            OPTIONS,
        );
    }

    async function processNextBatch({
        campaignPublicId,
        limit,
    }) {
        assertCampaignActivationAllowed();

        const lease = await claimProgress(
            campaignPublicId,
        );

        if (!lease) {
            return Object.freeze({
                processed: false,
                reason: 'progress_unavailable',
                deliveryAuthorized: false,
            });
        }

        // Recipient enrollment uses independent
        // transactions and existing duplicate protection.
        //
        // If interrupted before checkpointing, the
        // expired progress lease can be reclaimed.
        const batch = await audience.processAudienceBatch({
            campaignPublicId: lease.campaignPublicId,
            afterId:
                lease.afterId === '0'
                    ? null
                    : lease.afterId,
            limit,
        });

        const progress = await checkpoint(
            lease,
            batch,
        );

        return Object.freeze({
            processed: batch.processed === true,
            inspectedCount: batch.inspectedCount,
            enrolledCount: batch.enrolledCount,
            excludedCount: batch.excludedCount,
            progress,
            deliveryAuthorized: false,
        });
    }

    return Object.freeze({
        processNextBatch,
    });
}

export function getCampaignProgressCapabilities() {
    return Object.freeze({
        persistentAudienceCursor: true,
        progressLeaseFencing: true,
        interruptedBatchRecovery: true,
        duplicateEnrollmentReplayProtection: true,
        automaticProcessing: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
}