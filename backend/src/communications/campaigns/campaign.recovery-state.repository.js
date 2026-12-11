import { randomUUID } from 'node:crypto';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

const MAX_UINT64 = 18446744073709551615n;

const LIMITS = Object.freeze({
    maximumCandidates: 100,
    minimumLeaseSeconds: 30,
    maximumLeaseSeconds: 900,
    minimumSweepDelaySeconds: 60,
    maximumDelaySeconds: 86400,
    maximumFailures: 10,
    initialBackoffSeconds: 30,
});

const RECOVERABLE_STATUSES = new Set([
    'scheduled',
    'processing',
    'cancelled',
]);

function unsignedId(value, allowZero = false) {
    if (
        typeof value !== 'string' ||
        !/^(0|[1-9][0-9]{0,19})$/.test(value)
    ) {
        throw new TypeError(
            'Invalid campaign recovery identifier.',
        );
    }

    const parsed = BigInt(value);

    if (
        parsed > MAX_UINT64 ||
        (!allowZero && parsed === 0n)
    ) {
        throw new RangeError(
            'Campaign recovery identifier out of range.',
        );
    }

    return value;
}

function boundedInteger(value, minimum, maximum) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new RangeError(
            'Campaign recovery value out of range.',
        );
    }

    return value;
}

function normalizeLease(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        typeof input.token !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
            .test(input.token)
    ) {
        throw new TypeError(
            'Invalid campaign recovery lease.',
        );
    }

    return Object.freeze({
        campaignId:
            unsignedId(input.campaignId),

        token:
            input.token,

        version:
            unsignedId(input.version),

        cursor:
            unsignedId(input.cursor, true),
    });
}

function requireConnection(connection) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);
}

async function rows(
    connection,
    sql,
    parameters = [],
) {
    const [result] = await connection.execute(
        sql,
        parameters,
    );

    if (!Array.isArray(result)) {
        throw new Error(
            'Invalid campaign recovery query result.',
        );
    }

    return result;
}

async function mutate(
    connection,
    sql,
    parameters = [],
) {
    const [result] = await connection.execute(
        sql,
        parameters,
    );

    if (
        !result ||
        !Number.isSafeInteger(result.affectedRows) ||
        result.affectedRows < 0
    ) {
        throw new Error(
            'Invalid campaign recovery mutation result.',
        );
    }

    return result;
}

function result(fields = {}) {
    return Object.freeze({
        ...fields,
        providerRequests: 0,
        automaticRetryAllowed: false,
        deliveryAuthorized: false,
    });
}

// ============================================================
// Candidate discovery
// ============================================================

export async function discoverCampaignRecoveryCandidates(
    { limit = 25 } = {},
    connection,
) {
    requireConnection(connection);

    boundedInteger(
        limit,
        1,
        LIMITS.maximumCandidates,
    );

    const candidates = await rows(
        connection,
        `
        SELECT
            CAST(c.id AS CHAR) AS campaign_id,
            c.public_id,
            c.status AS campaign_status
        FROM communication_campaigns c
        LEFT JOIN communication_campaign_recovery r
            ON r.campaign_id = c.id
        WHERE c.status IN (
            'scheduled',
            'processing',
            'cancelled'
        )
        AND EXISTS (
            SELECT 1
            FROM communication_campaign_snapshots s
            WHERE s.campaign_id = c.id
        )
        AND (
            r.campaign_id IS NULL
            OR (
                r.status = 'idle'
                AND r.next_recovery_at <= UTC_TIMESTAMP(6)
            )
            OR (
                r.status = 'running'
                AND r.lease_expires_at <= UTC_TIMESTAMP(6)
            )
        )
        AND NOT EXISTS (
            SELECT 1
            FROM background_jobs j
            WHERE j.job_type = 'campaign_recovery'
            AND j.status IN ('pending', 'running')
            AND JSON_UNQUOTE(
                JSON_EXTRACT(
                    j.payload_json,
                    '$.campaignPublicId'
                )
            ) = c.public_id
        )
        ORDER BY
            COALESCE(
                r.next_recovery_at,
                c.created_at
            ),
            CASE
                WHEN c.status = 'cancelled' THEN 0
                ELSE 1
            END,
            c.id
        LIMIT ?
        `,
        [limit],
    );

    return Object.freeze(
        candidates.map((candidate) => {
            if (
                !RECOVERABLE_STATUSES.has(
                    candidate.campaign_status,
                )
            ) {
                throw new Error(
                    'Unexpected recovery candidate status.',
                );
            }

            return result({
                campaignId:
                    unsignedId(
                        candidate.campaign_id,
                    ),

                campaignPublicId:
                    normalizeCampaignPublicId(
                        candidate.public_id,
                    ),

                campaignStatus:
                    candidate.campaign_status,
            });
        }),
    );
}

// ============================================================
// Distributed recovery ownership
// ============================================================

export async function acquireCampaignRecoveryLease(
    {
        campaignPublicId,
        leaseSeconds = 120,
    },
    connection,
) {
    requireConnection(connection);

    const publicId =
        normalizeCampaignPublicId(
            campaignPublicId,
        );

    boundedInteger(
        leaseSeconds,
        LIMITS.minimumLeaseSeconds,
        LIMITS.maximumLeaseSeconds,
    );

    const parents = await rows(
        connection,
        `
        SELECT
            CAST(id AS CHAR) AS campaign_id,
            status
        FROM communication_campaigns
        WHERE public_id = ?
        FOR UPDATE
        `,
        [publicId],
    );

    if (parents.length !== 1) {
        return result({
            acquired: false,
            reason: 'campaign_unavailable',
        });
    }

    const parent = parents[0];

    if (
        !RECOVERABLE_STATUSES.has(
            parent.status,
        )
    ) {
        return result({
            acquired: false,
            reason: 'campaign_not_recoverable',
        });
    }

    const campaignId =
        unsignedId(parent.campaign_id);

    const snapshots = await rows(
        connection,
        `
        SELECT
            CAST(id AS CHAR) AS snapshot_id
        FROM communication_campaign_snapshots
        WHERE campaign_id = ?
        LIMIT 2
        FOR UPDATE
        `,
        [campaignId],
    );

    if (snapshots.length !== 1) {
        return result({
            acquired: false,
            reason: 'snapshot_unavailable',
        });
    }

    await mutate(
        connection,
        `
        INSERT INTO communication_campaign_recovery (
            campaign_id,
            status,
            next_recovery_at
        )
        VALUES (
            ?,
            'idle',
            UTC_TIMESTAMP(6)
        )
        ON DUPLICATE KEY UPDATE
            campaign_id = campaign_id
        `,
        [campaignId],
    );

    const token = randomUUID();

    const acquired = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            status = 'running',
            lease_token = ?,
            lease_version = lease_version + 1,
            lease_expires_at = TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            )
        WHERE campaign_id = ?
        AND lease_version < 18446744073709551615
        AND (
            (
                status = 'idle'
                AND next_recovery_at <= UTC_TIMESTAMP(6)
            )
            OR
            (
                status = 'running'
                AND lease_expires_at <= UTC_TIMESTAMP(6)
            )
        )
        `,
        [
            token,
            leaseSeconds,
            campaignId,
        ],
    );

    if (acquired.affectedRows === 0) {
        return result({
            acquired: false,
            reason: 'recovery_not_available',
        });
    }

    assertNewsletterMutation(acquired);

    const owned = await rows(
        connection,
        `
        SELECT
            CAST(cursor_id AS CHAR) AS cursor_id,
            CAST(lease_version AS CHAR) AS lease_version,
            lease_token
        FROM communication_campaign_recovery
        WHERE campaign_id = ?
        AND status = 'running'
        AND lease_token = ?
        FOR UPDATE
        `,
        [
            campaignId,
            token,
        ],
    );

    if (owned.length !== 1) {
        throw new Error(
            'Campaign recovery ownership verification failed.',
        );
    }

    return result({
        acquired: true,

        campaignPublicId:
            publicId,

        lease: normalizeLease({
            campaignId,
            token: owned[0].lease_token,
            version: owned[0].lease_version,
            cursor: owned[0].cursor_id,
        }),
    });
}

// ============================================================
// Ownership fencing
// ============================================================

export async function assertCampaignRecoveryOwnership(
    input,
    connection,
) {
    requireConnection(connection);

    const lease = normalizeLease(input);

    const owned = await rows(
        connection,
        `
        SELECT
            CAST(cursor_id AS CHAR) AS cursor_id,
            consecutive_failures
        FROM communication_campaign_recovery
        WHERE campaign_id = ?
        AND status = 'running'
        AND lease_token = ?
        AND lease_version = ?
        AND lease_expires_at > UTC_TIMESTAMP(6)
        FOR UPDATE
        `,
        [
            lease.campaignId,
            lease.token,
            lease.version,
        ],
    );

    if (owned.length !== 1) {
        throw new Error(
            'Campaign recovery ownership lost.',
        );
    }

    const cursor = unsignedId(
        owned[0].cursor_id,
        true,
    );

    if (cursor !== lease.cursor) {
        throw new Error(
            'Campaign recovery cursor ownership mismatch.',
        );
    }

    return Object.freeze({
        cursor,

        consecutiveFailures:
            boundedInteger(
                Number(
                    owned[0].consecutive_failures,
                ),
                0,
                LIMITS.maximumFailures,
            ),
    });
}

export async function renewCampaignRecoveryLease(
    input,
    leaseSeconds,
    connection,
) {
    requireConnection(connection);

    const lease = normalizeLease(input);

    boundedInteger(
        leaseSeconds,
        LIMITS.minimumLeaseSeconds,
        LIMITS.maximumLeaseSeconds,
    );

    const renewed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET lease_expires_at = TIMESTAMPADD(
            SECOND,
            ?,
            UTC_TIMESTAMP(6)
        )
        WHERE campaign_id = ?
        AND status = 'running'
        AND lease_token = ?
        AND lease_version = ?
        AND cursor_id = ?
        AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            leaseSeconds,
            lease.campaignId,
            lease.token,
            lease.version,
            lease.cursor,
        ],
    );

    assertNewsletterMutation(renewed);

    return result({
        renewed: true,
    });
}

// ============================================================
// Durable cursor checkpoint
// ============================================================

export async function persistCampaignRecoveryCheckpoint(
    {
        lease: input,
        nextCursor,
        scanExhausted = false,
        delaySeconds = 60,
    },
    connection,
) {
    requireConnection(connection);

    const lease = normalizeLease(input);

    const cursor = unsignedId(
        nextCursor,
        true,
    );

    if (typeof scanExhausted !== 'boolean') {
        throw new TypeError(
            'Invalid recovery exhaustion indicator.',
        );
    }

    boundedInteger(
        delaySeconds,
        scanExhausted
            ? LIMITS.minimumSweepDelaySeconds
            : 1,
        LIMITS.maximumDelaySeconds,
    );

    const ownership =
        await assertCampaignRecoveryOwnership(
            lease,
            connection,
        );

    if (
        BigInt(cursor) <
        BigInt(ownership.cursor)
    ) {
        throw new Error(
            'Persistent recovery cursor regressed.',
        );
    }

    if (
        !scanExhausted &&
        BigInt(cursor) ===
            BigInt(ownership.cursor)
    ) {
        throw new Error(
            'Recovery continuation made no progress.',
        );
    }

    const persistedCursor =
        scanExhausted
            ? '0'
            : cursor;

    const changed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            cursor_id = ?,
            status = 'idle',
            lease_token = NULL,
            lease_expires_at = NULL,
            next_recovery_at = TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            ),
            consecutive_failures = 0,
            last_failure_code = NULL,
            last_recovery_at = UTC_TIMESTAMP(6),
            completed_sweeps =
                completed_sweeps + ?
        WHERE campaign_id = ?
        AND status = 'running'
        AND lease_token = ?
        AND lease_version = ?
        AND lease_expires_at > UTC_TIMESTAMP(6)
        AND cursor_id = ?
        `,
        [
            persistedCursor,
            delaySeconds,
            scanExhausted ? 1 : 0,
            lease.campaignId,
            lease.token,
            lease.version,
            ownership.cursor,
        ],
    );

    assertNewsletterMutation(changed);

    return result({
        persisted: true,
        cursor: persistedCursor,
        sweepCompleted: scanExhausted,
        continuationRequired: !scanExhausted,
        recoveryDelaySeconds: delaySeconds,
    });
}

// ============================================================
// Persistent failure accounting and backoff
// ============================================================

export async function persistCampaignRecoveryFailure(
    input,
    connection,
) {
    requireConnection(connection);

    const lease = normalizeLease(input);

    const ownership =
        await assertCampaignRecoveryOwnership(
            lease,
            connection,
        );

    const failures = Math.min(
        LIMITS.maximumFailures,
        ownership.consecutiveFailures + 1,
    );

    const paused =
        failures >= LIMITS.maximumFailures;

    const delaySeconds = Math.min(
        LIMITS.maximumDelaySeconds,
        LIMITS.initialBackoffSeconds *
            (2 ** Math.min(failures - 1, 10)),
    );

    const changed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            status = ?,
            consecutive_failures = ?,
            last_failure_code = 'RECOVERY_FAILED',
            lease_token = NULL,
            lease_expires_at = NULL,
            next_recovery_at = TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            )
        WHERE campaign_id = ?
        AND status = 'running'
        AND lease_token = ?
        AND lease_version = ?
        AND cursor_id = ?
        AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            paused ? 'paused' : 'idle',
            failures,
            delaySeconds,
            lease.campaignId,
            lease.token,
            lease.version,
            lease.cursor,
        ],
    );

    assertNewsletterMutation(changed);

    return result({
        persisted: true,
        consecutiveFailures: failures,
        paused,
        recoveryDelaySeconds: delaySeconds,
    });
}

// ============================================================
// Completed campaign finalization
// ============================================================

export async function completeCampaignRecoveryState(
    input,
    connection,
) {
    requireConnection(connection);

    const lease = normalizeLease(input);

    const parents = await rows(
        connection,
        `
        SELECT status
        FROM communication_campaigns
        WHERE id = ?
        FOR UPDATE
        `,
        [lease.campaignId],
    );

    if (
        parents.length !== 1 ||
        parents[0].status !== 'completed'
    ) {
        return result({
            completed: false,
            reason: 'campaign_not_completed',
        });
    }

    await assertCampaignRecoveryOwnership(
        lease,
        connection,
    );

    const changed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            status = 'completed',
            cursor_id = 0,
            lease_token = NULL,
            lease_expires_at = NULL,
            consecutive_failures = 0,
            last_failure_code = NULL,
            completed_at = UTC_TIMESTAMP(6),
            last_recovery_at = UTC_TIMESTAMP(6)
        WHERE campaign_id = ?
        AND status = 'running'
        AND lease_token = ?
        AND lease_version = ?
        AND cursor_id = ?
        AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            lease.campaignId,
            lease.token,
            lease.version,
            lease.cursor,
        ],
    );

    assertNewsletterMutation(changed);

    return result({
        completed: true,
    });
}

// ============================================================
// Operational recovery state inspection
// ============================================================

export async function inspectCampaignRecoveryState(
    campaignPublicId,
    connection,
) {
    requireConnection(connection);

    const publicId =
        normalizeCampaignPublicId(
            campaignPublicId,
        );

    const found = await rows(
        connection,
        `
        SELECT
            c.public_id,
            c.status AS campaign_status,
            r.status AS recovery_status,
            CAST(r.cursor_id AS CHAR) AS cursor_id,
            CAST(r.lease_version AS CHAR) AS lease_version,
            CAST(r.completed_sweeps AS CHAR) AS completed_sweeps,
            r.consecutive_failures,
            r.next_recovery_at,
            r.last_recovery_at,
            r.last_failure_code,
            r.completed_at,
            CASE
                WHEN r.status = 'running'
                AND r.lease_expires_at > UTC_TIMESTAMP(6)
                THEN 1
                ELSE 0
            END AS ownership_active
        FROM communication_campaigns c
        LEFT JOIN communication_campaign_recovery r
            ON r.campaign_id = c.id
        WHERE c.public_id = ?
        LIMIT 1
        `,
        [publicId],
    );

    if (found.length !== 1) {
        return result({
            found: false,
        });
    }

    const state = found[0];

    return result({
        found: true,
        campaignPublicId: publicId,
        campaignStatus: state.campaign_status,
        recoveryStatus: state.recovery_status,
        cursor: state.cursor_id,
        leaseVersion: state.lease_version,
        completedSweeps: state.completed_sweeps,
        consecutiveFailures: state.consecutive_failures,
        nextRecoveryAt: state.next_recovery_at,
        lastRecoveryAt: state.last_recovery_at,
        lastFailureCode: state.last_failure_code,
        completedAt: state.completed_at,
        ownershipActive:
            Number(state.ownership_active) === 1,
    });
}

// ============================================================
// Capability declaration
// ============================================================

// ============================================================
// Terminal recovery reconciliation
// ============================================================

async function lockRecoveryParent(
    campaignPublicId,
    connection,
) {
    requireConnection(connection);

    const publicId =
        normalizeCampaignPublicId(campaignPublicId);

    const parents = await rows(
        connection,
        `
        SELECT
            CAST(id AS CHAR) AS campaign_id,
            public_id,
            status
        FROM communication_campaigns
        WHERE public_id = ?
        FOR UPDATE
        `,
        [publicId],
    );

    if (parents.length !== 1) {
        return null;
    }

    return Object.freeze({
        campaignId:
            unsignedId(parents[0].campaign_id),

        campaignPublicId:
            publicId,

        status:
            parents[0].status,
    });
}

async function lockRecoverySnapshot(
    campaignId,
    connection,
) {
    const snapshots = await rows(
        connection,
        `
        SELECT
            CAST(id AS CHAR) AS snapshot_id
        FROM communication_campaign_snapshots
        WHERE campaign_id = ?
        LIMIT 2
        FOR UPDATE
        `,
        [campaignId],
    );

    if (snapshots.length !== 1) {
        return null;
    }

    return unsignedId(
        snapshots[0].snapshot_id,
    );
}

async function lockPersistentRecoveryState(
    campaignId,
    connection,
) {
    const states = await rows(
        connection,
        `
        SELECT
            status,
            CAST(cursor_id AS CHAR) AS cursor_id,
            CAST(lease_version AS CHAR) AS lease_version,
            consecutive_failures,
            CASE
                WHEN lease_expires_at > UTC_TIMESTAMP(6)
                THEN 1
                ELSE 0
            END AS ownership_active
        FROM communication_campaign_recovery
        WHERE campaign_id = ?
        FOR UPDATE
        `,
        [campaignId],
    );

    if (states.length !== 1) {
        return null;
    }

    const state = states[0];

    return Object.freeze({
        status: state.status,

        cursor:
            unsignedId(state.cursor_id, true),

        version:
            unsignedId(state.lease_version, true),

        ownershipActive:
            Number(state.ownership_active) === 1,

        consecutiveFailures:
            boundedInteger(
                Number(state.consecutive_failures),
                0,
                LIMITS.maximumFailures,
            ),
    });
}

async function inspectCancelledRecoveryIntegrity(
    campaignId,
    snapshotId,
    connection,
) {
    const progress = await rows(
        connection,
        `
        SELECT status
        FROM communication_campaign_progress
        WHERE campaign_snapshot_id = ?
        FOR UPDATE
        `,
        [snapshotId],
    );

    if (
        progress.length !== 1 ||
        !['completed', 'cancelled'].includes(
            progress[0].status,
        )
    ) {
        return false;
    }

    const legacy = await rows(
        connection,
        `
        SELECT CAST(COUNT(*) AS CHAR) AS invalid_count
        FROM campaign_recipients
        WHERE campaign_id = ?
        `,
        [campaignId],
    );

    if (
        legacy.length !== 1 ||
        legacy[0].invalid_count !== '0'
    ) {
        return false;
    }

    const invalidRecipients = await rows(
        connection,
        `
        SELECT CAST(COUNT(*) AS CHAR) AS invalid_count
        FROM newsletter_delivery_outbox o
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
            OR (
                o.status = 'delivered'
                AND o.attempt_count <> 1
            )
            OR NOT EXISTS (
                SELECT 1
                FROM communication_campaign_enrollments e
                WHERE e.outbox_id = o.id
                AND e.campaign_snapshot_id =
                    o.campaign_snapshot_id
                AND e.subscriber_id = o.subscriber_id
                AND e.recipient_fingerprint =
                    o.recipient_fingerprint
                AND e.fingerprint_version =
                    o.fingerprint_version
            )
        )
        `,
        [snapshotId],
    );

    if (
        invalidRecipients.length !== 1 ||
        invalidRecipients[0].invalid_count !== '0'
    ) {
        return false;
    }

    const invalidEnrollments = await rows(
        connection,
        `
        SELECT CAST(COUNT(*) AS CHAR) AS invalid_count
        FROM communication_campaign_enrollments e
        LEFT JOIN newsletter_delivery_outbox o
            ON o.id = e.outbox_id
            AND o.campaign_snapshot_id =
                e.campaign_snapshot_id
            AND o.subscriber_id = e.subscriber_id
            AND o.recipient_fingerprint =
                e.recipient_fingerprint
            AND o.fingerprint_version =
                e.fingerprint_version
        WHERE e.campaign_snapshot_id = ?
        AND o.id IS NULL
        `,
        [snapshotId],
    );

    if (
        invalidEnrollments.length !== 1 ||
        invalidEnrollments[0].invalid_count !== '0'
    ) {
        return false;
    }

    const invalidAttempts = await rows(
        connection,
        `
        SELECT CAST(COUNT(*) AS CHAR) AS invalid_count
        FROM newsletter_dispatch_attempts a
        INNER JOIN newsletter_delivery_outbox o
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
                OR (
                    a.status = 'failed'
                    AND o.status = 'failed'
                    AND o.attempt_count = 1
                    AND a.started_at IS NOT NULL
                    AND a.provider_name IS NOT NULL
                    AND a.provider_account IS NOT NULL
                )
                OR (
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
        [snapshotId],
    );

    if (
        invalidAttempts.length !== 1 ||
        invalidAttempts[0].invalid_count !== '0'
    ) {
        return false;
    }

    const missingAttempts = await rows(
        connection,
        `
        SELECT CAST(COUNT(*) AS CHAR) AS invalid_count
        FROM newsletter_delivery_outbox o
        WHERE o.campaign_snapshot_id = ?
        AND o.attempt_count = 1
        AND NOT EXISTS (
            SELECT 1
            FROM newsletter_dispatch_attempts a
            WHERE a.outbox_id = o.id
            AND a.attempt_number = 1
        )
        `,
        [snapshotId],
    );

    return (
        missingAttempts.length === 1 &&
        missingAttempts[0].invalid_count === '0'
    );
}

export async function reconcileTerminalCampaignRecovery(
    campaignPublicId,
    connection,
) {
    requireConnection(connection);

    const parent = await lockRecoveryParent(
        campaignPublicId,
        connection,
    );

    if (!parent) {
        return result({
            finalized: false,
            reason: 'campaign_unavailable',
        });
    }

    if (
        !['completed', 'cancelled'].includes(
            parent.status,
        )
    ) {
        return result({
            finalized: false,
            reason: 'campaign_not_terminal',
        });
    }

    const snapshotId = await lockRecoverySnapshot(
        parent.campaignId,
        connection,
    );

    if (!snapshotId) {
        return result({
            finalized: false,
            reason: 'snapshot_unavailable',
        });
    }

    const state = await lockPersistentRecoveryState(
        parent.campaignId,
        connection,
    );

    if (state?.status === 'completed') {
        return result({
            finalized: true,
            changed: false,
            campaignStatus: parent.status,
        });
    }

    if (state?.ownershipActive) {
        return result({
            finalized: false,
            reason: 'recovery_ownership_active',
        });
    }

    if (parent.status === 'cancelled') {
        const reconciled =
            await inspectCancelledRecoveryIntegrity(
                parent.campaignId,
                snapshotId,
                connection,
            );

        if (!reconciled) {
            return result({
                finalized: false,
                reason: 'cancellation_not_reconciled',
            });
        }
    }

    if (!state) {
        const inserted = await mutate(
            connection,
            `
            INSERT INTO communication_campaign_recovery (
                campaign_id,
                status,
                completed_at,
                last_recovery_at
            )
            VALUES (
                ?,
                'completed',
                UTC_TIMESTAMP(6),
                UTC_TIMESTAMP(6)
            )
            `,
            [parent.campaignId],
        );

        assertNewsletterMutation(inserted);

        return result({
            finalized: true,
            changed: true,
            campaignStatus: parent.status,
        });
    }

    const changed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            status = 'completed',
            cursor_id = 0,
            lease_token = NULL,
            lease_expires_at = NULL,
            consecutive_failures = 0,
            last_failure_code = NULL,
            completed_at = UTC_TIMESTAMP(6),
            last_recovery_at = UTC_TIMESTAMP(6)
        WHERE campaign_id = ?
        AND lease_version = ?
        AND cursor_id = ?
        AND status = ?
        AND (
            status <> 'running'
            OR lease_expires_at <= UTC_TIMESTAMP(6)
        )
        `,
        [
            parent.campaignId,
            state.version,
            state.cursor,
            state.status,
        ],
    );

    assertNewsletterMutation(changed);

    return result({
        finalized: true,
        changed: true,
        campaignStatus: parent.status,
    });
}

// ============================================================
// Administrative persistence primitives
//
// These are internal repository operations.
// They are not authorized HTTP operations.
// A transaction-owning administrative service must enforce
// permissions, reauthentication and audit recording.
// ============================================================

export async function persistCampaignRecoveryPause(
    {
        campaignPublicId,
        expectedVersion,
    },
    connection,
) {
    requireConnection(connection);

    const version = unsignedId(
        expectedVersion,
        true,
    );

    const parent = await lockRecoveryParent(
        campaignPublicId,
        connection,
    );

    if (
        !parent ||
        !RECOVERABLE_STATUSES.has(parent.status)
    ) {
        return result({
            changed: false,
            reason: 'campaign_not_recoverable',
        });
    }

    const snapshotId = await lockRecoverySnapshot(
        parent.campaignId,
        connection,
    );

    if (!snapshotId) {
        return result({
            changed: false,
            reason: 'snapshot_unavailable',
        });
    }

    const state = await lockPersistentRecoveryState(
        parent.campaignId,
        connection,
    );

    if (
        !state ||
        state.version !== version ||
        state.ownershipActive ||
        state.status === 'completed'
    ) {
        return result({
            changed: false,
            reason: 'recovery_state_conflict',
        });
    }

    if (state.status === 'paused') {
        return result({
            changed: false,
            paused: true,
            leaseVersion: state.version,
        });
    }

    const changed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            status = 'paused',
            lease_token = NULL,
            lease_expires_at = NULL,
            lease_version = lease_version + 1,
            last_failure_code = 'ADMINISTRATIVE_PAUSE'
        WHERE campaign_id = ?
        AND lease_version = ?
        AND lease_version < 18446744073709551615
        AND cursor_id = ?
        AND status = ?
        AND (
            status = 'idle'
            OR (
                status = 'running'
                AND lease_expires_at <= UTC_TIMESTAMP(6)
            )
        )
        `,
        [
            parent.campaignId,
            version,
            state.cursor,
            state.status,
        ],
    );

    assertNewsletterMutation(changed);

    return result({
        changed: true,
        paused: true,
        leaseVersion:
            (BigInt(version) + 1n).toString(),
    });
}

export async function persistCampaignRecoveryResume(
    {
        campaignPublicId,
        expectedVersion,
    },
    connection,
) {
    requireConnection(connection);

    const version = unsignedId(
        expectedVersion,
        true,
    );

    const parent = await lockRecoveryParent(
        campaignPublicId,
        connection,
    );

    if (
        !parent ||
        !RECOVERABLE_STATUSES.has(parent.status)
    ) {
        return result({
            changed: false,
            reason: 'campaign_not_recoverable',
        });
    }

    const snapshotId = await lockRecoverySnapshot(
        parent.campaignId,
        connection,
    );

    if (!snapshotId) {
        return result({
            changed: false,
            reason: 'snapshot_unavailable',
        });
    }

    const state = await lockPersistentRecoveryState(
        parent.campaignId,
        connection,
    );

    if (
        !state ||
        state.status !== 'paused' ||
        state.version !== version ||
        state.ownershipActive
    ) {
        return result({
            changed: false,
            reason: 'recovery_state_conflict',
        });
    }

    const changed = await mutate(
        connection,
        `
        UPDATE communication_campaign_recovery
        SET
            status = 'idle',
            lease_version = lease_version + 1,
            consecutive_failures = 0,
            last_failure_code = NULL,
            next_recovery_at = UTC_TIMESTAMP(6)
        WHERE campaign_id = ?
        AND status = 'paused'
        AND lease_version = ?
        AND lease_version < 18446744073709551615
        AND cursor_id = ?
        AND lease_token IS NULL
        AND lease_expires_at IS NULL
        AND completed_at IS NULL
        `,
        [
            parent.campaignId,
            version,
            state.cursor,
        ],
    );

    assertNewsletterMutation(changed);

    return result({
        changed: true,
        resumed: true,
        cursor: state.cursor,
        leaseVersion:
            (BigInt(version) + 1n).toString(),
    });
}

export function getCampaignRecoveryStateCapabilities() {
    return Object.freeze({
        persistentRecoverySchemaPrepared: true,
        candidateDiscoveryPrepared: true,
        recoveryLeaseAcquisitionPrepared: true,
        expiredOwnershipReclamationPrepared: true,
        ownershipVersionFencingPrepared: true,
        ownershipTokenFencingPrepared: true,
        ownershipCursorFencingPrepared: true,
        leaseRenewalPrepared: true,
        persistentCheckpointPrepared: true,
        periodicSweepResetPrepared: true,
        failureBackoffPrepared: true,
        repeatedFailurePausePrepared: true,
        completedCampaignStatePrepared: true,
        releasedOwnershipFinalizationPrepared: true,
        cancelledRecoveryFinalizationPrepared: true,
        cancellationProgressIntegrityPrepared: true,
        cancellationEnrollmentIntegrityPrepared: true,
        cancellationAttemptIntegrityPrepared: true,
        administrativePausePersistencePrepared: true,
        administrativeResumePersistencePrepared: true,
        administrativeVersionFencingPrepared: true,
        administrativeCursorPreservationPrepared: true,
        administrativeAuthorizationIntegrated: false,
        administrativeAuditIntegrated: false,
        terminalReconciliationCallerIntegrated: true,
        operationalStateInspectionPrepared: true,
        ownershipTokenExcludedFromInspection: true,

        recipientMutationFencingIntegrated: true,
        centralHandlerIntegrated: true,
        automaticContinuationIntegrated: true,
        automaticSchedulingEnabled: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
