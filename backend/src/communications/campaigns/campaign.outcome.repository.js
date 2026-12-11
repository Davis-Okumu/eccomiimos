import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

const OUTCOME_ACTIVATION = Object.freeze({
    enabled: false,
    authenticatedProviderEvidenceIntegrated: false,
    dispatchAttemptSynchronizationIntegrated: false,
    lifecycleCompletionIntegrated: false,
    runtimeVerified: false,
});

const OUTBOX_STATUSES = Object.freeze([
    'pending',
    'leased',
    'dispatching',
    'accepted',
    'delivered',
    'uncertain',
    'failed',
    'cancelled',
    'expired',
]);

const TERMINAL_STATUSES = Object.freeze([
    'delivered',
    'failed',
    'cancelled',
    'expired',
]);

function result(fields) {
    return Object.freeze({
        ...fields,
        deliveryAuthorized: false,
    });
}

function normalizeInternalId(value) {
    const id = String(value);

    if (
        !/^[1-9][0-9]{0,19}$/.test(id) ||
        BigInt(id) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid campaign internal identifier.',
        );
    }

    return id;
}

function normalizeCount(value) {
    const count = String(value);

    if (!/^(0|[1-9][0-9]*)$/.test(count)) {
        throw new Error(
            'Invalid campaign recipient count.',
        );
    }

    return BigInt(count);
}

function assertOutcomeActivationAllowed() {
    assertCampaignActivationAllowed();

    if (
        !OUTCOME_ACTIVATION.enabled ||
        !OUTCOME_ACTIVATION
            .authenticatedProviderEvidenceIntegrated ||
        !OUTCOME_ACTIVATION
            .dispatchAttemptSynchronizationIntegrated ||
        !OUTCOME_ACTIVATION
            .lifecycleCompletionIntegrated ||
        !OUTCOME_ACTIVATION.runtimeVerified
    ) {
        throw new Error(
            'Campaign outcome persistence is disabled.',
        );
    }
}

/**
 * Lock the campaign recipient association using
 * the authoritative enrollment and outbox relationship.
 *
 * Never correlate recipients using email addresses,
 * names or caller-supplied campaign identifiers alone.
 */
export async function lockCampaignOutcomeRecipient(
    outboxPublicId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const publicId =
        normalizeCampaignPublicId(outboxPublicId);

    const rows = await queryRows(
        `
        SELECT
            CAST(o.id AS CHAR) AS outbox_id,
            o.public_id AS outbox_public_id,
            CAST(o.subscriber_id AS CHAR)
                AS subscriber_id,
            CAST(o.campaign_snapshot_id AS CHAR)
                AS snapshot_id,
            CAST(s.campaign_id AS CHAR)
                AS campaign_id,
            CAST(e.id AS CHAR) AS enrollment_id,
            o.status AS outbox_status,
            o.attempt_count,
            CAST(o.lease_version AS CHAR)
                AS lease_version,
            o.completed_at IS NOT NULL
                AS already_completed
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
        INNER JOIN communication_campaign_snapshots AS s
            ON s.id = o.campaign_snapshot_id
        WHERE o.public_id = ?
          AND o.purpose = 'campaign'
        LIMIT 1
        FOR UPDATE
        `,
        [publicId],
        connection,
    );

    if (rows.length === 0) {
        return null;
    }

    if (rows.length !== 1) {
        throw new Error(
            'Unexpected campaign recipient cardinality.',
        );
    }

    const row = rows[0];

    if (!OUTBOX_STATUSES.includes(row.outbox_status)) {
        throw new Error(
            'Unknown campaign recipient status.',
        );
    }

    const attemptCount = Number(row.attempt_count);

    if (
        !Number.isSafeInteger(attemptCount) ||
        attemptCount < 0 ||
        attemptCount > 65535
    ) {
        throw new Error(
            'Invalid campaign attempt count.',
        );
    }

    return result({
        outboxId: normalizeInternalId(row.outbox_id),
        outboxPublicId: row.outbox_public_id,
        subscriberId: normalizeInternalId(
            row.subscriber_id,
        ),
        snapshotId: normalizeInternalId(
            row.snapshot_id,
        ),
        campaignId: normalizeInternalId(
            row.campaign_id,
        ),
        enrollmentId: normalizeInternalId(
            row.enrollment_id,
        ),
        status: row.outbox_status,
        attemptCount,
        leaseVersion: String(row.lease_version),
        alreadyCompleted:
            Number(row.already_completed) === 1,
    });
}

/**
 * Derive campaign counters from authoritative
 * recipient states instead of incrementing mutable
 * counters for each received event.
 *
 * Repeated inspection cannot double-count an outcome.
 */
export async function readCampaignOutcomeAccounting(
    snapshotId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const id = normalizeInternalId(snapshotId);

    const rows = await queryRows(
        `
        SELECT
            COUNT(*) AS enrolled_count,

            COALESCE(SUM(
                CASE
                    WHEN o.id IS NULL THEN 1
                    ELSE 0
                END
            ), 0) AS invalid_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'pending' THEN 1
                    ELSE 0
                END
            ), 0) AS pending_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'leased' THEN 1
                    ELSE 0
                END
            ), 0) AS leased_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'dispatching' THEN 1
                    ELSE 0
                END
            ), 0) AS dispatching_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'accepted' THEN 1
                    ELSE 0
                END
            ), 0) AS accepted_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'delivered' THEN 1
                    ELSE 0
                END
            ), 0) AS delivered_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'uncertain' THEN 1
                    ELSE 0
                END
            ), 0) AS uncertain_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'failed' THEN 1
                    ELSE 0
                END
            ), 0) AS failed_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'cancelled' THEN 1
                    ELSE 0
                END
            ), 0) AS cancelled_count,

            COALESCE(SUM(
                CASE
                    WHEN o.status = 'expired' THEN 1
                    ELSE 0
                END
            ), 0) AS expired_count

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
        `,
        [id],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Campaign accounting unavailable.',
        );
    }

    const row = rows[0];

    const enrolled = normalizeCount(
        row.enrolled_count,
    );

    const invalid = normalizeCount(
        row.invalid_count,
    );

    const counts = {
        pending: normalizeCount(row.pending_count),
        leased: normalizeCount(row.leased_count),
        dispatching: normalizeCount(
            row.dispatching_count,
        ),
        accepted: normalizeCount(row.accepted_count),
        delivered: normalizeCount(
            row.delivered_count,
        ),
        uncertain: normalizeCount(
            row.uncertain_count,
        ),
        failed: normalizeCount(row.failed_count),
        cancelled: normalizeCount(
            row.cancelled_count,
        ),
        expired: normalizeCount(row.expired_count),
    };

    const classified = Object.values(counts).reduce(
        (total, count) => total + count,
        0n,
    );

    if (
        invalid !== 0n ||
        classified !== enrolled
    ) {
        throw new Error(
            'Campaign recipient accounting mismatch.',
        );
    }

    const orphaned = await queryRows(
        `
        SELECT COUNT(*) AS orphaned_count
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
        [id],
        connection,
    );

    if (
        orphaned.length !== 1 ||
        normalizeCount(
            orphaned[0].orphaned_count,
        ) !== 0n
    ) {
        throw new Error(
            'Orphaned campaign outbox records detected.',
        );
    }

    const terminal =
        counts.delivered +
        counts.failed +
        counts.cancelled +
        counts.expired;

    const outstanding =
        counts.pending +
        counts.leased +
        counts.dispatching +
        counts.accepted +
        counts.uncertain;

    if (terminal + outstanding !== enrolled) {
        throw new Error(
            'Campaign terminal accounting mismatch.',
        );
    }

    const serialized = Object.fromEntries(
        Object.entries(counts).map(
            ([status, count]) => [
                status,
                count.toString(),
            ],
        ),
    );

    return result({
        snapshotId: id,
        enrolledCount: enrolled.toString(),
        terminalCount: terminal.toString(),
        outstandingCount: outstanding.toString(),
        counts: Object.freeze(serialized),
        allRecipientsTerminal: outstanding === 0n,
        reconciliationRequired:
            counts.uncertain > 0n,
        completionAuthorized: false,
    });
}

/**
 * Inspect audience completion and recipient accounting.
 *
 * This is an eligibility result, not permission to
 * complete the campaign.
 */
export async function inspectCampaignOutcomeCompletion(
    snapshotId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const id = normalizeInternalId(snapshotId);

    const progress = await queryRows(
        `
        SELECT status
        FROM communication_campaign_progress
        WHERE campaign_snapshot_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [id],
        connection,
    );

    if (
        progress.length !== 1 ||
        progress[0].status !== 'completed'
    ) {
        return result({
            eligible: false,
            reason: 'audience_processing_incomplete',
            completionAuthorized: false,
        });
    }

    const accounting =
        await readCampaignOutcomeAccounting(
            id,
            connection,
        );

    if (accounting.reconciliationRequired) {
        return result({
            eligible: false,
            reason: 'recipient_reconciliation_required',
            accounting,
            completionAuthorized: false,
        });
    }

    if (!accounting.allRecipientsTerminal) {
        return result({
            eligible: false,
            reason: 'recipient_processing_incomplete',
            accounting,
            completionAuthorized: false,
        });
    }

    return result({
        eligible: true,
        reason: 'recipient_accounting_complete',
        accounting,
        completionAuthorized: false,
    });
}

/**
 * Persist an undispatched recipient cancellation or
 * expiry. Active leases and uncertain provider outcomes
 * must be handled through their respective recovery
 * and reconciliation operations.
 */
export async function persistPendingCampaignTermination(
    outboxPublicId,
    status,
    connection,
) {
    assertOutcomeActivationAllowed();
    requireNewsletterTransaction(connection);

    if (!['cancelled', 'expired'].includes(status)) {
        throw new TypeError(
            'Unsupported campaign termination status.',
        );
    }

    const recipient =
        await lockCampaignOutcomeRecipient(
            outboxPublicId,
            connection,
        );

    if (!recipient) {
        return result({
            changed: false,
            reason: 'recipient_unavailable',
        });
    }

    if (recipient.status === status) {
        return result({
            changed: false,
            duplicate: true,
            status,
        });
    }

    if (
        recipient.status !== 'pending' ||
        recipient.attemptCount !== 0
    ) {
        return result({
            changed: false,
            reason: 'recipient_requires_reconciliation',
        });
    }

    const attempts = await queryRows(
        `
        SELECT id
        FROM newsletter_dispatch_attempts
        WHERE outbox_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [recipient.outboxId],
        connection,
    );

    if (attempts.length !== 0) {
        return result({
            changed: false,
            reason: 'dispatch_attempt_exists',
        });
    }

    const mutation = await executeMutation(
        `
        UPDATE newsletter_delivery_outbox AS o
        INNER JOIN communication_campaign_snapshots AS s
            ON s.id = o.campaign_snapshot_id
        INNER JOIN communication_campaigns AS c
            ON c.id = s.campaign_id
        SET
            o.status = ?,
            o.completed_at = UTC_TIMESTAMP(6)
        WHERE o.id = ?
          AND o.status = 'pending'
          AND o.purpose = 'campaign'
          AND o.attempt_count = 0
          AND o.lease_token IS NULL
          AND o.lease_expires_at IS NULL
          AND o.completed_at IS NULL
          AND (
              (
                  ? = 'expired'
                  AND o.expires_at <= UTC_TIMESTAMP(6)
              )
              OR
              (
                  ? = 'cancelled'
                  AND c.status = 'cancelled'
              )
          )
        `,
        [
            status,
            recipient.outboxId,
            status,
            status,
        ],
        connection,
    );

    if (mutation.affectedRows === 0) {
        return result({
            changed: false,
            reason: 'termination_condition_unavailable',
        });
    }

    assertNewsletterMutation(mutation);

    return result({
        changed: true,
        status,
        outboxPublicId: recipient.outboxPublicId,
        completionReassessmentRequired: true,
    });
}


const PROVIDER_OUTCOME_STATUSES = Object.freeze([
    'accepted',
    'delivered',
    'failed',
    'uncertain',
]);

function normalizeProviderReference(value, maximum) {
    if (
        typeof value !== 'string' ||
        value.length < 1 ||
        value.length > maximum ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:@-]*$/.test(value)
    ) {
        throw new TypeError(
            'Invalid campaign provider reference.',
        );
    }

    return value;
}

function normalizeCampaignProviderOutcome(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            'Campaign provider outcome required.',
        );
    }

    const allowed = [
        'outboxPublicId',
        'attemptPublicId',
        'providerName',
        'providerAccount',
        'providerMessageId',
        'status',
    ];

    const descriptors =
        Object.getOwnPropertyDescriptors(input);

    if (
        Reflect.ownKeys(descriptors).some(
            (key) =>
                typeof key !== 'string' ||
                !allowed.includes(key) ||
                !Object.hasOwn(
                    descriptors[key],
                    'value',
                ),
        )
    ) {
        throw new TypeError(
            'Unexpected campaign outcome properties.',
        );
    }

    const status = input.status;

    if (!PROVIDER_OUTCOME_STATUSES.includes(status)) {
        throw new TypeError(
            'Unsupported campaign provider outcome.',
        );
    }

    const providerMessageId =
        input.providerMessageId === null ||
        input.providerMessageId === undefined
            ? null
            : normalizeProviderReference(
                input.providerMessageId,
                191,
            );

    if (
        ['accepted', 'delivered'].includes(status) &&
        providerMessageId === null
    ) {
        throw new TypeError(
            'Confirmed provider message identifier required.',
        );
    }

    return Object.freeze({
        outboxPublicId: normalizeCampaignPublicId(
            input.outboxPublicId,
        ),
        attemptPublicId: normalizeCampaignPublicId(
            input.attemptPublicId,
        ),
        providerName: normalizeProviderReference(
            input.providerName,
            64,
        ),
        providerAccount: normalizeProviderReference(
            input.providerAccount,
            100,
        ),
        providerMessageId,
        status,
    });
}

/**
 * Outcome transitions are monotonic.
 *
 * An uncertain result cannot authorize another attempt.
 * A delayed acceptance cannot downgrade a delivered
 * recipient.
 */
function classifyCampaignOutcomeTransition(
    current,
    requested,
) {
    if (current === requested) {
        return 'duplicate';
    }

    if (
        current === 'delivered' &&
        requested === 'accepted'
    ) {
        return 'older_outcome';
    }

    const transitions = {
        dispatching: [
            'accepted',
            'delivered',
            'failed',
            'uncertain',
        ],
        uncertain: [
            'accepted',
            'delivered',
            'failed',
        ],
        accepted: [
            'delivered',
            'failed',
        ],
    };

    if (
        !Object.hasOwn(transitions, current) ||
        !transitions[current].includes(requested)
    ) {
        return 'conflict';
    }

    return 'apply';
}

/**
 * Persist a correlated campaign provider outcome.
 *
 * Activation remains prohibited until authenticated
 * provider evidence and transaction ownership are
 * integrated by the calling service.
 *
 * The caller must roll back the entire transaction
 * if either mutation fails.
 */
export async function persistCampaignProviderOutcome(
    input,
    connection,
) {
    assertOutcomeActivationAllowed();
    requireNewsletterTransaction(connection);

    const outcome =
        normalizeCampaignProviderOutcome(input);

    const recipient =
        await lockCampaignOutcomeRecipient(
            outcome.outboxPublicId,
            connection,
        );

    if (!recipient) {
        return result({
            changed: false,
            reason: 'recipient_unavailable',
            retryAllowed: false,
        });
    }

    /*
     * The current campaign attempt contract supports
     * one durable dispatch attempt per recipient.
     */
    if (recipient.attemptCount !== 1) {
        return result({
            changed: false,
            reason: 'attempt_accounting_conflict',
            retryAllowed: false,
        });
    }

    const attempts = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            attempt_number,
            CAST(lease_version AS CHAR)
                AS lease_version,
            provider_name,
            provider_account,
            provider_message_id,
            status,
            started_at,
            resolved_at
        FROM newsletter_dispatch_attempts
        WHERE outbox_id = ?
        ORDER BY attempt_number DESC
        LIMIT 1
        FOR UPDATE
        `,
        [recipient.outboxId],
        connection,
    );

    if (attempts.length !== 1) {
        return result({
            changed: false,
            reason: 'dispatch_attempt_unavailable',
            retryAllowed: false,
        });
    }

    const attempt = attempts[0];

    if (
        attempt.public_id !==
            outcome.attemptPublicId ||
        Number(attempt.attempt_number) !==
            recipient.attemptCount ||
        attempt.lease_version !==
            recipient.leaseVersion ||
        attempt.provider_name !==
            outcome.providerName ||
        attempt.provider_account !==
            outcome.providerAccount ||
        attempt.started_at === null
    ) {
        return result({
            changed: false,
            reason: 'dispatch_correlation_conflict',
            retryAllowed: false,
        });
    }

    if (
        attempt.provider_message_id !== null &&
        outcome.providerMessageId !== null &&
        attempt.provider_message_id !==
            outcome.providerMessageId
    ) {
        return result({
            changed: false,
            reason: 'provider_message_conflict',
            retryAllowed: false,
        });
    }

    if (attempt.status !== recipient.status) {
        return result({
            changed: false,
            reason: 'attempt_state_conflict',
            retryAllowed: false,
        });
    }

    const transition =
        classifyCampaignOutcomeTransition(
            recipient.status,
            outcome.status,
        );

    if (
        transition === 'duplicate' ||
        transition === 'older_outcome'
    ) {
        return result({
            changed: false,
            duplicate: transition === 'duplicate',
            olderOutcome:
                transition === 'older_outcome',
            status: recipient.status,
            retryAllowed: false,
        });
    }

    if (transition !== 'apply') {
        return result({
            changed: false,
            reason: 'outcome_transition_conflict',
            retryAllowed: false,
        });
    }

    const terminal = [
        'delivered',
        'failed',
    ].includes(outcome.status);

    const failureCode =
        outcome.status === 'uncertain'
            ? 'PROVIDER_OUTCOME_UNKNOWN'
            : outcome.status === 'failed'
                ? 'PROVIDER_DELIVERY_FAILED'
                : null;

    /*
     * Persist the attempt outcome first.
     *
     * A provider message identifier may be established
     * once, but never replaced by a conflicting value.
     */
    const attemptMutation = await executeMutation(
        `
        UPDATE newsletter_dispatch_attempts
        SET
            status = ?,
            provider_message_id = COALESCE(
                provider_message_id,
                ?
            ),
            failure_code = ?,
            resolved_at = CASE
                WHEN ? = 1
                THEN COALESCE(
                    resolved_at,
                    UTC_TIMESTAMP(6)
                )
                ELSE NULL
            END
        WHERE id = ?
          AND outbox_id = ?
          AND public_id = ?
          AND status = ?
          AND attempt_number = ?
          AND lease_version = ?
          AND provider_name = ?
          AND provider_account = ?
          AND started_at IS NOT NULL
          AND (
              provider_message_id IS NULL
              OR ? IS NULL
              OR provider_message_id = ?
          )
        `,
        [
            outcome.status,
            outcome.providerMessageId,
            failureCode,
            terminal ? 1 : 0,
            normalizeInternalId(
                attempt.internal_id,
            ),
            recipient.outboxId,
            outcome.attemptPublicId,
            attempt.status,
            recipient.attemptCount,
            recipient.leaseVersion,
            outcome.providerName,
            outcome.providerAccount,
            outcome.providerMessageId,
            outcome.providerMessageId,
        ],
        connection,
    );

    assertNewsletterMutation(attemptMutation);

    /*
     * Synchronize the authoritative recipient state
     * within the same transaction.
     */
    const outboxMutation = await executeMutation(
        `
        UPDATE newsletter_delivery_outbox
        SET
            status = ?,
            lease_token = NULL,
            lease_expires_at = NULL,
            completed_at = CASE
                WHEN ? = 1
                THEN COALESCE(
                    completed_at,
                    UTC_TIMESTAMP(6)
                )
                ELSE NULL
            END
        WHERE id = ?
          AND public_id = ?
          AND purpose = 'campaign'
          AND status = ?
          AND attempt_count = ?
          AND lease_version = ?
          AND completed_at IS NULL
        `,
        [
            outcome.status,
            terminal ? 1 : 0,
            recipient.outboxId,
            recipient.outboxPublicId,
            recipient.status,
            recipient.attemptCount,
            recipient.leaseVersion,
        ],
        connection,
    );

    assertNewsletterMutation(outboxMutation);

    return result({
        changed: true,
        status: outcome.status,
        snapshotId: recipient.snapshotId,
        attemptPublicId:
            outcome.attemptPublicId,
        attemptSynchronizationComplete: true,
        recipientSynchronizationComplete: true,
        completionReassessmentRequired: true,
        reconciliationRequired:
            outcome.status === 'uncertain',
        retryAllowed: false,
    });
}

/**
 * Campaign completion is assessed separately from
 * provider outcome persistence.
 *
 * This avoids locking a campaign parent after locking
 * an arbitrary recipient in the outcome transaction.
 */
export async function inspectCampaignCompletionCandidate(
    snapshotId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const id = normalizeInternalId(snapshotId);

    const campaigns = await queryRows(
        `
        SELECT
            CAST(c.id AS CHAR) AS campaign_id,
            c.public_id AS campaign_public_id,
            c.status
        FROM communication_campaigns AS c
        INNER JOIN communication_campaign_snapshots AS s
            ON s.campaign_id = c.id
        WHERE s.id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [id],
        connection,
    );

    if (campaigns.length !== 1) {
        return result({
            eligible: false,
            reason: 'campaign_unavailable',
            completionAuthorized: false,
        });
    }

    const campaign = campaigns[0];

    if (
        ['completed', 'cancelled'].includes(
            campaign.status,
        )
    ) {
        return result({
            eligible: false,
            reason: 'campaign_already_terminal',
            status: campaign.status,
            completionAuthorized: false,
        });
    }

    const inspection =
        await inspectCampaignOutcomeCompletion(
            id,
            connection,
        );

    return result({
        ...inspection,
        campaignId: normalizeInternalId(
            campaign.campaign_id,
        ),
        campaignPublicId:
            campaign.campaign_public_id,
        currentStatus: campaign.status,
        completionAuthorized: false,
    });
}

export function getCampaignOutcomeCapabilities() {
    return Object.freeze({
        authoritativeEnrollmentAssociation: true,
        recipientFingerprintCorrelation: true,
        recipientOutcomeAccounting: true,
        orphanedRecipientDetection: true,
        terminalOutcomeAccounting: true,
        uncertainRecipientAccounting: true,
        duplicateTerminationPrevention: true,
        audienceCompletionInspection: true,
        pendingCancellationMutationPrepared: true,
        pendingExpiryMutationPrepared: true,

        authenticatedProviderEvidenceIntegrated: false,
        dispatchAttemptSynchronizationIntegrated: false,
        confirmedProviderOutcomePersistence: false,
        providerOutcomeMutationStatements: true,
        dispatchAttemptMutationStatements: true,
        providerReferenceCorrelation: true,
        monotonicOutcomeTransitions: true,
        duplicateProviderOutcomeDetection: true,
        olderAcceptanceProtection: true,
        singleAttemptPolicyPreserved: true,
        uncertainOutcomeRetryProhibited: true,
        campaignParentCompletionInspection: true,
        campaignCompletionMutationIntegrated: false,
        lifecycleCompletionIntegrated: false,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,

        terminalStatuses: TERMINAL_STATUSES,
    });
}
