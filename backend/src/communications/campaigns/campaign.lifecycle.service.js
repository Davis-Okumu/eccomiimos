import {
    assertCampaignRecoveryOwnership,
    renewCampaignRecoveryLease,
    persistCampaignRecoveryCheckpoint,
} from './campaign.recovery-state.repository.js';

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
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    lockCampaign,
} from './campaign.repository.js';

const OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function safeCount(value) {
    const count = String(value);

    if (!/^(0|[1-9][0-9]*)$/.test(count)) {
        throw new Error(
            'Invalid campaign lifecycle count.',
        );
    }

    return BigInt(count);
}

function result(fields) {
    return Object.freeze({
        ...fields,
        deliveryAuthorized: false,
    });
}

async function lockCampaignSnapshot(
    campaign,
    connection,
) {
    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            CAST(template_id AS CHAR)
                AS template_id
        FROM communication_campaign_snapshots
        WHERE campaign_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [campaign.internal_id],
        connection,
    );

    if (rows.length === 0) {
        return null;
    }

    if (
        rows.length !== 1 ||
        rows[0].template_id !== campaign.template_id
    ) {
        throw new Error(
            'Campaign snapshot integrity violation.',
        );
    }

    return rows[0];
}

export function createCampaignLifecycleService({
    secret,
}) {
    const fingerprints =
        createPersistentFingerprintService({
            secret,
        });

    async function cancelAudienceProgress(
        publicId,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        await fingerprints.assertRegisteredKey(
            connection,
        );

        const campaign = await lockCampaign(
            normalizeCampaignPublicId(publicId),
            connection,
        );

        if (
            !campaign ||
            campaign.status !== 'cancelled'
        ) {
            throw new Error(
                'Campaign cancellation state required.',
            );
        }

        const snapshot = await lockCampaignSnapshot(
            campaign,
            connection,
        );

        if (!snapshot) {
            return result({
                cancelled: true,
                progressAffected: 0,
            });
        }

        const progress = await executeMutation(
            `
            UPDATE communication_campaign_progress
            SET
                status = 'cancelled',
                lease_token = NULL,
                lease_expires_at = NULL,
                completed_at = UTC_TIMESTAMP(6)
            WHERE campaign_snapshot_id = ?
              AND status IN (
                  'pending',
                  'processing'
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            !Number.isSafeInteger(
                progress.affectedRows,
            ) ||
            progress.affectedRows < 0 ||
            progress.affectedRows > 1
        ) {
            throw new Error(
                'Unexpected progress cancellation result.',
            );
        }

        return result({
            cancelled: true,
            progressAffected:
                progress.affectedRows,
        });
    }

    async function inspectCompletion(
        campaign,
        snapshot,
        connection,
    ) {
        const progress = await queryRows(
            `
            SELECT status
            FROM communication_campaign_progress
            WHERE campaign_snapshot_id = ?
            LIMIT 1
            FOR UPDATE
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            progress.length !== 1 ||
            progress[0].status !== 'completed'
        ) {
            return result({
                eligible: false,
                reason: 'audience_processing_incomplete',
            });
        }

        const integrity = await queryRows(
            `
            SELECT COUNT(*) AS total
            FROM communication_campaign_enrollments AS e
            LEFT JOIN newsletter_delivery_outbox AS o
                ON o.id = e.outbox_id
               AND o.campaign_snapshot_id =
                   e.campaign_snapshot_id
               AND o.subscriber_id =
                   e.subscriber_id
               AND o.recipient_fingerprint =
                   e.recipient_fingerprint
               AND o.fingerprint_version =
                   e.fingerprint_version
               AND o.purpose = 'campaign'
            WHERE e.campaign_snapshot_id = ?
              AND o.id IS NULL
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            safeCount(integrity[0].total) !== 0n
        ) {
            return result({
                eligible: false,
                reason: 'enrollment_integrity_violation',
            });
        }

        const orphaned = await queryRows(
            `
            SELECT COUNT(*) AS total
            FROM newsletter_delivery_outbox AS o
            LEFT JOIN communication_campaign_enrollments AS e
                ON e.outbox_id = o.id
               AND e.campaign_snapshot_id =
                   o.campaign_snapshot_id
               AND e.subscriber_id =
                   o.subscriber_id
               AND e.recipient_fingerprint =
                   o.recipient_fingerprint
               AND e.fingerprint_version =
                   o.fingerprint_version
            WHERE o.campaign_snapshot_id = ?
              AND (
                  e.id IS NULL
                  OR o.purpose <> 'campaign'
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            safeCount(orphaned[0].total) !== 0n
        ) {
            return result({
                eligible: false,
                reason: 'outbox_integrity_violation',
            });
        }

        const legacy = await queryRows(
            `
            SELECT COUNT(*) AS total
            FROM campaign_recipients
            WHERE campaign_id = ?
            `,
            [campaign.internal_id],
            connection,
        );

        if (
            safeCount(legacy[0].total) !== 0n
        ) {
            return result({
                eligible: false,
                reason: 'legacy_recipients_require_review',
            });
        }

        const unresolved = await queryRows(
            `
            SELECT COUNT(*) AS total
            FROM newsletter_delivery_outbox
            WHERE campaign_snapshot_id = ?
              AND status NOT IN (
                  'delivered',
                  'failed',
                  'cancelled',
                  'expired'
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            safeCount(unresolved[0].total) !== 0n
        ) {
            return result({
                eligible: false,
                reason: 'deliveries_unresolved',
            });
        }

        const attempts = await queryRows(
            `
            SELECT COUNT(*) AS total
            FROM newsletter_dispatch_attempts AS a
            INNER JOIN newsletter_delivery_outbox AS o
                ON o.id = a.outbox_id
            WHERE o.campaign_snapshot_id = ?
              AND (
                  a.status IN (
                      'prepared',
                      'dispatching',
                      'accepted',
                      'uncertain'
                  )
                  OR (
                      a.status = 'delivered'
                      AND o.status <> 'delivered'
                  )
                  OR (
                      a.status = 'failed'
                      AND o.status <> 'failed'
                  )
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            safeCount(attempts[0].total) !== 0n
        ) {
            return result({
                eligible: false,
                reason: 'dispatch_attempts_unresolved',
            });
        }

        const missingEvidence = await queryRows(
            `
            SELECT COUNT(*) AS total
            FROM newsletter_delivery_outbox AS o
            LEFT JOIN newsletter_dispatch_attempts AS a
                ON a.outbox_id = o.id
               AND a.attempt_number = o.attempt_count
               AND a.status = 'delivered'
               AND a.provider_name IS NOT NULL
               AND a.provider_account IS NOT NULL
               AND a.provider_message_id IS NOT NULL
               AND a.resolved_at IS NOT NULL
            WHERE o.campaign_snapshot_id = ?
              AND o.status = 'delivered'
              AND a.id IS NULL
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            safeCount(missingEvidence[0].total) !== 0n
        ) {
            return result({
                eligible: false,
                reason: 'delivery_evidence_missing',
            });
        }


        /*
         * The existing audience and delivery checks must
         * succeed before these additional terminal
         * integrity checks are evaluated.
         */
        const terminalIntegrity = await queryRows(
            `
            SELECT CAST(COUNT(*) AS CHAR) AS total
            FROM newsletter_delivery_outbox AS o
            WHERE o.campaign_snapshot_id = ?
              AND (
                  o.purpose <> 'campaign'
                  OR o.status NOT IN (
                      'delivered',
                      'failed',
                      'cancelled',
                      'expired'
                  )
                  OR o.completed_at IS NULL
                  OR o.lease_token IS NOT NULL
                  OR o.lease_expires_at IS NOT NULL
                  OR o.attempt_count > 1
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            terminalIntegrity.length !== 1 ||
            String(terminalIntegrity[0].total) !== '0'
        ) {
            return result({
                eligible: false,
                reason: 'terminal_accounting_invalid',
            });
        }

        /*
         * Every existing dispatch attempt must have
         * a terminal state compatible with its outbox.
         *
         * Prepared or uncertain attempts must not be
         * silently treated as completed.
         */
        const invalidAttempts = await queryRows(
            `
            SELECT CAST(COUNT(*) AS CHAR) AS total
            FROM newsletter_dispatch_attempts AS a
            INNER JOIN newsletter_delivery_outbox AS o
                ON o.id = a.outbox_id
            WHERE o.campaign_snapshot_id = ?
              AND (
                  a.attempt_number <> 1
                  OR a.lease_version <> o.lease_version
                  OR a.resolved_at IS NULL
                  OR NOT (
                      (
                          a.status = 'delivered'
                          AND o.status = 'delivered'
                          AND o.attempt_count = 1
                          AND a.started_at IS NOT NULL
                          AND a.provider_name IS NOT NULL
                          AND a.provider_account IS NOT NULL
                          AND a.provider_message_id IS NOT NULL
                      )
                      OR
                      (
                          a.status = 'failed'
                          AND o.status = 'failed'
                          AND o.attempt_count = 1
                          AND a.started_at IS NOT NULL
                          AND a.provider_name IS NOT NULL
                          AND a.provider_account IS NOT NULL
                      )
                      OR
                      (
                          a.status = 'abandoned'
                          AND o.status IN (
                              'cancelled',
                              'expired',
                              'failed'
                          )
                          AND o.attempt_count = 0
                          AND a.started_at IS NULL
                          AND a.provider_name IS NULL
                          AND a.provider_account IS NULL
                          AND a.provider_message_id IS NULL
                      )
                  )
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            invalidAttempts.length !== 1 ||
            String(invalidAttempts[0].total) !== '0'
        ) {
            return result({
                eligible: false,
                reason: 'terminal_attempt_integrity_invalid',
            });
        }

        /*
         * A recipient claiming one dispatch must have
         * its corresponding durable attempt record.
         */
        const missingAttempts = await queryRows(
            `
            SELECT CAST(COUNT(*) AS CHAR) AS total
            FROM newsletter_delivery_outbox AS o
            LEFT JOIN newsletter_dispatch_attempts AS a
                ON a.outbox_id = o.id
               AND a.attempt_number = 1
            WHERE o.campaign_snapshot_id = ?
              AND (
                  (
                      o.attempt_count = 1
                      AND a.id IS NULL
                  )
                  OR (
                      o.status = 'delivered'
                      AND o.attempt_count <> 1
                  )
              )
            `,
            [snapshot.internal_id],
            connection,
        );

        if (
            missingAttempts.length !== 1 ||
            String(missingAttempts[0].total) !== '0'
        ) {
            return result({
                eligible: false,
                reason: 'terminal_attempt_missing',
            });
        }

        return result({
            eligible: true,
        });
    }

    async function completeCampaign(publicId) {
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

                if (!campaign) {
                    return result({
                        completed: false,
                        reason: 'campaign_unavailable',
                    });
                }

                if (campaign.status === 'completed') {
                    return result({
                        completed: true,
                        existing: true,
                    });
                }

                if (
                    !['scheduled', 'processing'].includes(
                        campaign.status,
                    )
                ) {
                    return result({
                        completed: false,
                        reason: 'campaign_state_ineligible',
                    });
                }

                const snapshot =
                    await lockCampaignSnapshot(
                        campaign,
                        connection,
                    );

                if (!snapshot) {
                    return result({
                        completed: false,
                        reason: 'snapshot_unavailable',
                    });
                }

                const eligibility =
                    await inspectCompletion(
                        campaign,
                        snapshot,
                        connection,
                    );

                if (eligibility.eligible !== true) {
                    return result({
                        completed: false,
                        reason: eligibility.reason,
                    });
                }

                const mutation =
                    await executeMutation(
                        `
                        UPDATE communication_campaigns
                        SET
                            status = 'completed',
                            completed_at = UTC_TIMESTAMP(6)
                        WHERE id = ?
                          AND status IN (
                              'scheduled',
                              'processing'
                          )
                          AND scheduled_at <=
                              UTC_TIMESTAMP(6)
                          AND completed_at IS NULL
                        `,
                        [campaign.internal_id],
                        connection,
                    );

                if (mutation.affectedRows === 0) {
                    return result({
                        completed: false,
                        reason: 'campaign_not_due',
                    });
                }

                assertNewsletterMutation(mutation);

                return result({
                    completed: true,
                    existing: false,
                    publicId: campaignPublicId,
                });
            },
            OPTIONS,
        );
    }

    async function reconcileCancelledAttempts({
        limit = 50,
    } = {}) {
        assertCampaignActivationAllowed();

        if (
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            throw new TypeError(
                'Invalid reconciliation batch size.',
            );
        }

        return withTransaction(
            async (connection) => {
                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const rows = await queryRows(
                    `
                    SELECT
                        CAST(a.id AS CHAR)
                            AS attempt_id
                    FROM newsletter_dispatch_attempts AS a
                    INNER JOIN newsletter_delivery_outbox AS o
                        ON o.id = a.outbox_id
                    INNER JOIN communication_campaign_snapshots AS s
                        ON s.id = o.campaign_snapshot_id
                    INNER JOIN communication_campaigns AS c
                        ON c.id = s.campaign_id
                    WHERE a.status = 'prepared'
                      AND a.started_at IS NULL
                      AND a.provider_name IS NULL
                      AND a.provider_account IS NULL
                      AND a.provider_message_id IS NULL
                      AND a.resolved_at IS NULL
                      AND a.attempt_number = 1
                      AND a.lease_version = o.lease_version
                      AND o.purpose = 'campaign'
                      AND o.status = 'cancelled'
                      AND o.attempt_count = 0
                      AND c.status = 'cancelled'
                    ORDER BY a.id
                    LIMIT ?
                    FOR UPDATE SKIP LOCKED
                    `,
                    [limit],
                    connection,
                );

                let abandonedCount = 0;

                for (const row of rows) {
                    const mutation =
                        await executeMutation(
                            `
                            UPDATE newsletter_dispatch_attempts
                            SET
                                status = 'abandoned',
                                failure_code =
                                    'CAMPAIGN_CANCELLED',
                                resolved_at =
                                    UTC_TIMESTAMP(6)
                            WHERE id = ?
                              AND status = 'prepared'
                              AND started_at IS NULL
                              AND provider_name IS NULL
                              AND provider_account IS NULL
                              AND provider_message_id IS NULL
                              AND resolved_at IS NULL
                              AND attempt_number = 1
                            `,
                            [row.attempt_id],
                            connection,
                        );

                    assertNewsletterMutation(mutation);

                    abandonedCount += 1;
                }

                return result({
                    inspectedCount: rows.length,
                    abandonedCount,
                    automaticRetry: false,
                });
            },
            OPTIONS,
        );
    }


    /**
     * Reconcile a bounded set of campaign recipients.
     *
     * All mutations remain subject to the campaign
     * activation policy. No provider calls are made.
     *
     * Parent, snapshot, recipient and attempt records
     * are locked before any recovery mutation.
     */
    async function recoverCampaignRecipients({
        publicId,
        limit = 50,
        afterId = '0',
        recoveryLease,
        signal,
    }) {
        assertCampaignActivationAllowed();

        const campaignPublicId =
            normalizeCampaignPublicId(publicId);

        if (
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            throw new TypeError(
                'Invalid campaign recovery batch size.',
            );
        }

        if (
            typeof afterId !== 'string' ||
            !/^(0|[1-9][0-9]{0,19})$/.test(afterId) ||
            BigInt(afterId) > 18446744073709551615n
        ) {
            throw new TypeError(
                'Invalid campaign recovery cursor.',
            );
        }

        if (
            !recoveryLease ||
            recoveryLease.cursor !== afterId
        ) {
            throw new Error(
                'Persistent campaign recovery ownership is required.',
            );
        }

        if (signal?.aborted) {
            throw new Error(
                'Campaign recovery execution aborted.',
            );
        }

        return withTransaction(
            async (connection) => {
                requireNewsletterTransaction(connection);

                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const campaign = await lockCampaign(
                    campaignPublicId,
                    connection,
                );

                if (!campaign) {
                    return result({
                        changed: false,
                        reason: 'campaign_unavailable',
                        automaticRetry: false,
                    });
                }

                if (
                    String(campaign.internal_id) !==
                    recoveryLease.campaignId
                ) {
                    throw new Error(
                        'Campaign recovery ownership identity mismatch.',
                    );
                }

                await assertCampaignRecoveryOwnership(
                    recoveryLease,
                    connection,
                );

                await renewCampaignRecoveryLease(
                    recoveryLease,
                    120,
                    connection,
                );

                if (signal?.aborted) {
                    throw new Error(
                        'Campaign recovery execution aborted.',
                    );
                }

                if (
                    ![
                        'scheduled',
                        'processing',
                        'cancelled',
                    ].includes(campaign.status)
                ) {
                    return result({
                        changed: false,
                        reason: 'campaign_not_recoverable',
                        automaticRetry: false,
                    });
                }

                const snapshot =
                    await lockCampaignSnapshot(
                        campaign,
                        connection,
                    );

                if (!snapshot) {
                    return result({
                        changed: false,
                        reason: 'snapshot_unavailable',
                        automaticRetry: false,
                    });
                }

                const cancelled =
                    campaign.status === 'cancelled';

                let progressAffected = 0;

                if (cancelled) {
                    const progress =
                        await cancelAudienceProgress(
                            campaignPublicId,
                            connection,
                        );

                    progressAffected =
                        progress.progressAffected;

                    if (
                        !Number.isSafeInteger(
                            progressAffected,
                        ) ||
                        progressAffected < 0 ||
                        progressAffected > 1
                    ) {
                        throw new Error(
                            'Invalid progress recovery count.',
                        );
                    }
                }

                /*
                 * Select only recipients that require
                 * cancellation, expiry or lease recovery.
                 *
                 * Accepted and uncertain outcomes are
                 * deliberately excluded.
                 */
                const recipients = await queryRows(
                    `
                    SELECT
                        CAST(o.id AS CHAR) AS internal_id,
                        o.public_id,
                        o.status,
                        o.attempt_count,
                        CAST(o.lease_version AS CHAR)
                            AS lease_version,

                        CASE
                            WHEN o.expires_at <=
                                UTC_TIMESTAMP(6)
                            THEN 1
                            ELSE 0
                        END AS is_expired,

                        CASE
                            WHEN o.lease_expires_at <=
                                UTC_TIMESTAMP(6)
                            THEN 1
                            ELSE 0
                        END AS lease_expired

                    FROM newsletter_delivery_outbox AS o

                    INNER JOIN communication_campaign_enrollments AS e
                        ON e.outbox_id = o.id
                       AND e.campaign_snapshot_id =
                           o.campaign_snapshot_id
                       AND e.subscriber_id =
                           o.subscriber_id
                       AND e.recipient_fingerprint =
                           o.recipient_fingerprint
                       AND e.fingerprint_version =
                           o.fingerprint_version

                    WHERE o.campaign_snapshot_id = ?
                      AND o.id > ?
                      AND o.purpose = 'campaign'
                      AND o.completed_at IS NULL

                      AND (
                          (
                              o.status IN (
                                  'pending',
                                  'leased'
                              )
                              AND (
                                  ? = 1
                                  OR o.expires_at <=
                                      UTC_TIMESTAMP(6)
                                  OR (
                                      o.status = 'leased'
                                      AND o.lease_expires_at <=
                                          UTC_TIMESTAMP(6)
                                  )
                              )
                          )
                          OR
                          (
                              o.status = 'dispatching'
                              AND o.lease_expires_at <=
                                  UTC_TIMESTAMP(6)
                          )
                      )

                    ORDER BY o.id
                    LIMIT ?
                    FOR UPDATE SKIP LOCKED
                    `,
                    [
                        snapshot.internal_id,
                        afterId,
                        cancelled ? 1 : 0,
                        limit,
                    ],
                    connection,
                );

                if (
                    !Array.isArray(recipients) ||
                    recipients.length > limit
                ) {
                    throw new Error(
                        'Invalid recovery candidate batch.',
                    );
                }

                const summary = {
                    inspectedCount: recipients.length,
                    cancelledCount: 0,
                    expiredCount: 0,
                    releasedCount: 0,
                    uncertainCount: 0,
                    abandonedCount: 0,
                    manualReviewCount: 0,
                };

                for (const recipient of recipients) {
                    const attemptCount =
                        Number(recipient.attempt_count);

                    if (
                        !Number.isSafeInteger(attemptCount) ||
                        attemptCount < 0 ||
                        attemptCount > 1
                    ) {
                        summary.manualReviewCount++;
                        continue;
                    }

                    const attempts = await queryRows(
                        `
                        SELECT
                            CAST(id AS CHAR)
                                AS internal_id,

                            attempt_number,

                            CAST(lease_version AS CHAR)
                                AS lease_version,

                            status,
                            provider_name,
                            provider_account,
                            provider_message_id,
                            started_at,
                            resolved_at

                        FROM newsletter_dispatch_attempts

                        WHERE outbox_id = ?

                        ORDER BY attempt_number
                        LIMIT 2
                        FOR UPDATE
                        `,
                        [recipient.internal_id],
                        connection,
                    );

                    if (attempts.length > 1) {
                        summary.manualReviewCount++;
                        continue;
                    }

                    const attempt =
                        attempts.length === 1
                            ? attempts[0]
                            : null;

                    if (
                        attempt &&
                        (
                            Number(
                                attempt.attempt_number,
                            ) !== 1 ||
                            attempt.lease_version !==
                                recipient.lease_version
                        )
                    ) {
                        summary.manualReviewCount++;
                        continue;
                    }

                    /*
                     * An expired active dispatch is
                     * uncertain, never automatically
                     * eligible for another send.
                     */
                    if (
                        recipient.status === 'dispatching'
                    ) {
                        if (
                            attemptCount !== 1 ||
                            Number(
                                recipient.lease_expired,
                            ) !== 1 ||
                            !attempt ||
                            attempt.status !== 'dispatching' ||
                            attempt.started_at === null ||
                            attempt.resolved_at !== null ||
                            attempt.provider_name === null ||
                            attempt.provider_account === null ||
                            attempt.provider_message_id !== null
                        ) {
                            summary.manualReviewCount++;
                            continue;
                        }

                        const uncertainAttempt =
                            await executeMutation(
                                `
                                UPDATE newsletter_dispatch_attempts

                                SET
                                    status = 'uncertain',
                                    failure_code =
                                        'LEASE_EXPIRED'

                                WHERE id = ?
                                  AND outbox_id = ?
                                  AND attempt_number = 1
                                  AND lease_version = ?
                                  AND status = 'dispatching'
                                  AND started_at IS NOT NULL
                                  AND resolved_at IS NULL
                                  AND provider_name IS NOT NULL
                                  AND provider_account IS NOT NULL
                                  AND provider_message_id IS NULL
                                `,
                                [
                                    attempt.internal_id,
                                    recipient.internal_id,
                                    recipient.lease_version,
                                ],
                                connection,
                            );

                        assertNewsletterMutation(
                            uncertainAttempt,
                        );

                        const uncertainRecipient =
                            await executeMutation(
                                `
                                UPDATE newsletter_delivery_outbox

                                SET
                                    status = 'uncertain',
                                    lease_token = NULL,
                                    lease_expires_at = NULL

                                WHERE id = ?
                                  AND campaign_snapshot_id = ?
                                  AND purpose = 'campaign'
                                  AND status = 'dispatching'
                                  AND attempt_count = 1
                                  AND lease_version = ?
                                  AND lease_expires_at <=
                                      UTC_TIMESTAMP(6)
                                  AND completed_at IS NULL
                                `,
                                [
                                    recipient.internal_id,
                                    snapshot.internal_id,
                                    recipient.lease_version,
                                ],
                                connection,
                            );

                        assertNewsletterMutation(
                            uncertainRecipient,
                        );

                        summary.uncertainCount++;
                        continue;
                    }

                    /*
                     * Cancellation and expiry require
                     * proof that dispatch never started.
                     */
                    if (
                        ![
                            'pending',
                            'leased',
                        ].includes(recipient.status) ||
                        attemptCount !== 0
                    ) {
                        summary.manualReviewCount++;
                        continue;
                    }

                    const expired =
                        Number(recipient.is_expired) === 1;

                    if (!cancelled && !expired) {
                        /*
                         * Release only a demonstrably
                         * undispatched lease with no
                         * durable attempt record.
                         *
                         * A prepared or abandoned
                         * attempt is never deleted or
                         * replaced automatically.
                         */
                        if (
                            recipient.status !== 'leased' ||
                            Number(
                                recipient.lease_expired,
                            ) !== 1 ||
                            attempt !== null
                        ) {
                            summary.manualReviewCount++;
                            continue;
                        }

                        const release =
                            await executeMutation(
                                `
                                UPDATE newsletter_delivery_outbox

                                SET
                                    status = 'pending',
                                    lease_token = NULL,
                                    lease_expires_at = NULL

                                WHERE id = ?
                                  AND campaign_snapshot_id = ?
                                  AND purpose = 'campaign'
                                  AND status = 'leased'
                                  AND attempt_count = 0
                                  AND lease_version = ?
                                  AND lease_token IS NOT NULL
                                  AND lease_expires_at <=
                                      UTC_TIMESTAMP(6)
                                  AND expires_at >
                                      UTC_TIMESTAMP(6)
                                  AND completed_at IS NULL
                                  AND NOT EXISTS (
                                      SELECT 1
                                      FROM newsletter_dispatch_attempts
                                      WHERE outbox_id = ?
                                  )
                                `,
                                [
                                    recipient.internal_id,
                                    snapshot.internal_id,
                                    recipient.lease_version,
                                    recipient.internal_id,
                                ],
                                connection,
                            );

                        assertNewsletterMutation(release);

                        summary.releasedCount++;
                        continue;
                    }

                    const terminalStatus =
                        cancelled
                            ? 'cancelled'
                            : 'expired';

                    const failureCode =
                        cancelled
                            ? 'CAMPAIGN_CANCELLED'
                            : 'RECIPIENT_EXPIRED';

                    if (attempt) {
                        if (
                            attempt.status !== 'prepared' ||
                            attempt.started_at !== null ||
                            attempt.resolved_at !== null ||
                            attempt.provider_name !== null ||
                            attempt.provider_account !== null ||
                            attempt.provider_message_id !== null
                        ) {
                            summary.manualReviewCount++;
                            continue;
                        }

                        const abandonment =
                            await executeMutation(
                                `
                                UPDATE newsletter_dispatch_attempts

                                SET
                                    status = 'abandoned',
                                    failure_code = ?,
                                    resolved_at =
                                        UTC_TIMESTAMP(6)

                                WHERE id = ?
                                  AND outbox_id = ?
                                  AND attempt_number = 1
                                  AND lease_version = ?
                                  AND status = 'prepared'
                                  AND started_at IS NULL
                                  AND resolved_at IS NULL
                                  AND provider_name IS NULL
                                  AND provider_account IS NULL
                                  AND provider_message_id IS NULL
                                `,
                                [
                                    failureCode,
                                    attempt.internal_id,
                                    recipient.internal_id,
                                    recipient.lease_version,
                                ],
                                connection,
                            );

                        assertNewsletterMutation(
                            abandonment,
                        );

                        summary.abandonedCount++;
                    }

                    const terminalMutation =
                        await executeMutation(
                            `
                            UPDATE newsletter_delivery_outbox

                            SET
                                status = ?,
                                lease_token = NULL,
                                lease_expires_at = NULL,
                                completed_at =
                                    UTC_TIMESTAMP(6)

                            WHERE id = ?
                              AND campaign_snapshot_id = ?
                              AND purpose = 'campaign'
                              AND status = ?
                              AND attempt_count = 0
                              AND lease_version = ?
                              AND completed_at IS NULL

                              AND (
                                  ? = 1
                                  OR expires_at <=
                                      UTC_TIMESTAMP(6)
                              )
                            `,
                            [
                                terminalStatus,
                                recipient.internal_id,
                                snapshot.internal_id,
                                recipient.status,
                                recipient.lease_version,
                                cancelled ? 1 : 0,
                            ],
                            connection,
                        );

                    assertNewsletterMutation(
                        terminalMutation,
                    );

                    if (
                        terminalStatus === 'cancelled'
                    ) {
                        summary.cancelledCount++;
                    } else {
                        summary.expiredCount++;
                    }
                }

                /*
                 * Each inspected recipient must have
                 * exactly one recovery classification.
                 */
                const classifiedCount =
                    summary.cancelledCount +
                    summary.expiredCount +
                    summary.releasedCount +
                    summary.uncertainCount +
                    summary.manualReviewCount;

                if (
                    classifiedCount !==
                        summary.inspectedCount ||
                    summary.abandonedCount >
                        (
                            summary.cancelledCount +
                            summary.expiredCount
                        )
                ) {
                    throw new Error(
                        'Campaign recovery accounting mismatch.',
                    );
                }

                const remainder =
                    await inspectCampaignCancellationRemainder(
                        snapshot.internal_id,
                        connection,
                    );

                const recoveryResult = result({
                    ...summary,

                    campaignPublicId,

                    changed:
                        summary.cancelledCount > 0 ||
                        summary.expiredCount > 0 ||
                        summary.releasedCount > 0 ||
                        summary.uncertainCount > 0 ||
                        progressAffected > 0,

                    progressAffected,

                    batchLimit: limit,

                    nextCursor:
                        recipients.length > 0
                            ? recipients[
                                recipients.length - 1
                            ].internal_id
                            : afterId,

                    scanExhausted:
                        recipients.length < limit,

                    batchLimitReached:
                        recipients.length === limit,

                    remainingCount:
                        remainder.remainingCount,

                    unresolvedDispatchCount:
                        remainder.unresolvedDispatchCount,

                    cancellationReconciled:
                        cancelled &&
                        remainder.cancellationReconciled,

                    completionReassessmentRequired:
                        !cancelled &&
                        (
                            summary.expiredCount > 0 ||
                            summary.uncertainCount > 0
                        ),

                    automaticRetry: false,
                    providerRequests: 0,
                    providerCancellationAuthorized: false,
                });

                if (signal?.aborted) {
                    throw new Error(
                        'Campaign recovery execution aborted.',
                    );
                }

                const checkpoint =
                    await persistCampaignRecoveryCheckpoint(
                        {
                            lease: recoveryLease,

                            nextCursor:
                                recoveryResult.nextCursor,

                            scanExhausted:
                                recoveryResult.scanExhausted,

                            delaySeconds:
                                recoveryResult.scanExhausted
                                    ? 60
                                    : 1,
                        },
                        connection,
                    );

                if (checkpoint.persisted !== true) {
                    throw new Error(
                        'Campaign recovery checkpoint failed.',
                    );
                }

                return result({
                    ...recoveryResult,
                    checkpointPersisted: true,
                    persistedCursor: checkpoint.cursor,
                    recoveryDelaySeconds:
                        checkpoint.recoveryDelaySeconds,
                });
            },
            OPTIONS,
        );
    }

    async function reconcileProviderOutcome() {
        throw new Error(
            'Authenticated provider reconciliation is locked.',
        );
    }

    return Object.freeze({
        cancelAudienceProgress,
        completeCampaign,
        reconcileCancelledAttempts,
        recoverCampaignRecipients,
        reconcileProviderOutcome,
    });
}


/**
 * Inspect the authoritative cancellation remainder.
 *
 * This operation does not contact providers, authorize
 * delivery, or change an unresolved dispatch outcome.
 */
export async function inspectCampaignCancellationRemainder(
    snapshotId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const id = String(snapshotId);

    if (
        !/^[1-9][0-9]{0,19}$/.test(id) ||
        BigInt(id) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid campaign snapshot identifier.',
        );
    }

    const rows = await queryRows(
        `
        SELECT
            CAST(COUNT(*) AS CHAR) AS total,

            CAST(
                COALESCE(
                    SUM(
                        status IN ('pending', 'leased')
                    ),
                    0
                ) AS CHAR
            ) AS undispatched,

            CAST(
                COALESCE(
                    SUM(
                        status IN (
                            'dispatching',
                            'accepted',
                            'uncertain'
                        )
                    ),
                    0
                ) AS CHAR
            ) AS unresolved,

            CAST(
                COALESCE(
                    SUM(
                        status IN (
                            'delivered',
                            'failed',
                            'cancelled',
                            'expired'
                        )
                    ),
                    0
                ) AS CHAR
            ) AS terminal,

            CAST(
                COALESCE(
                    SUM(
                        status IN (
                            'delivered',
                            'failed',
                            'cancelled',
                            'expired'
                        )
                        AND (
                            completed_at IS NULL
                            OR lease_token IS NOT NULL
                            OR lease_expires_at IS NOT NULL
                        )
                    ),
                    0
                ) AS CHAR
            ) AS invalid_terminal

        FROM newsletter_delivery_outbox
        WHERE campaign_snapshot_id = ?
          AND purpose = 'campaign'
        `,
        [id],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Invalid campaign cancellation accounting.',
        );
    }

    function readCount(value) {
        if (
            typeof value !== 'string' ||
            !/^(0|[1-9][0-9]*)$/.test(value)
        ) {
            throw new Error(
                'Invalid cancellation count.',
            );
        }

        return BigInt(value);
    }

    const row = rows[0];

    const total = readCount(row.total);
    const undispatched = readCount(row.undispatched);
    const unresolved = readCount(row.unresolved);
    const terminal = readCount(row.terminal);

    const invalidTerminal =
        readCount(row.invalid_terminal);

    if (
        undispatched + unresolved + terminal !== total ||
        invalidTerminal > terminal
    ) {
        throw new Error(
            'Campaign cancellation accounting mismatch.',
        );
    }

    return Object.freeze({
        snapshotId: id,
        totalCount: total.toString(),
        undispatchedCount: undispatched.toString(),
        unresolvedDispatchCount: unresolved.toString(),
        terminalCount: terminal.toString(),
        invalidTerminalCount: invalidTerminal.toString(),

        remainingCount:
            (undispatched + unresolved).toString(),

        cancellationReconciled:
            undispatched === 0n &&
            unresolved === 0n &&
            invalidTerminal === 0n,

        providerCancellationAuthorized: false,
        automaticRetryAllowed: false,
        deliveryAuthorized: false,
    });
}

export function getCampaignLifecycleCapabilities() {
    return Object.freeze({
        audienceCancellationPersistence: true,
        campaignCompletionInspection: true,
        campaignCompletionMutationPrepared: true,
        legacyRecipientSchemaReconciled: true,
        terminalTimestampAccounting: true,
        terminalAttemptStateCorrelation: true,
        terminalAttemptIdentityCorrelation: true,
        missingAttemptDetection: true,
        completionTimestampFencing: true,
        cancellationRemainderInspection: true,
        cancellationTerminalIntegrityInspection: true,
        automaticProviderCancellation: false,
        authenticatedOutcomeCallerIntegrated: false,
        centralWorkerIntegrated: false,
        enrollmentIntegrityInspection: true,
        legacyRecipientConflictInspection: true,
        unresolvedAttemptInspection: true,
        boundedCancelledAttemptReconciliation: true,
        boundedCampaignRecipientRecovery: true,
        cancellationRecoveryMutationPrepared: true,
        recipientExpiryMutationPrepared: true,
        expiredDispatchUncertaintyPrepared: true,
        preparedAttemptAbandonmentIntegrated: true,
        recoveryEnrollmentCorrelation: true,
        recoveryAttemptIdentityFencing: true,
        recoveryLeaseVersionFencing: true,
        recoveryAggregateAccounting: true,
        recoveryCursorPagination: true,
        attemptFreeLeaseRelease: true,
        preparedAttemptAutomaticReuse: false,
        recoveryCancellationRemainderInspection: true,
        recoveryCompletionReassessmentSignal: true,
        expiredUndispatchedLeaseReleaseIntegrated: true,
        automaticRecoverySchedulingIntegrated: false,
        recoveryRuntimeVerified: false,
        automaticUncertainRetry: false,
        authenticatedProviderReconciliation: false,
        atomicDispatchAuthorization: false,
        automaticLifecycleProcessing: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
