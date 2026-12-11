import {
    queryRows,
    queryOne,
} from '../database/index.js';

import {
    OUTBOX_FAILURE_CODE,
    OUTBOX_STATUS,
    OUTBOX_LIMITS,
} from './outbox.constants.js';

import {
    assertOutboxPublicId,
    assertOutboxStatus,
    assertOutboxEventType,
    assertOutboxAggregateType,
    assertOutboxAggregateId,
    normalizeOutboxDatabaseId,
    normalizeOutboxInspectionLimit,
    normalizeOutboxAttemptCount,
    toOutboxSqlDate,
} from './outbox.policy.js';

/**
 * Read-only operational inspection.
 *
 * Event bodies and lease credentials are never selected.
 * Internal identifiers are retained only for pagination.
 */

const INSPECTION_COLUMNS = `
    CAST(id AS CHAR) AS internal_id,
    public_id,
    event_type,
    aggregate_type,
    aggregate_id,
    status,
    attempt_count,
    DATE_FORMAT(
        available_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS available_at,
    DATE_FORMAT(
        lease_expires_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS lease_expires_at,
    DATE_FORMAT(
        processed_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS processed_at,
    failure_code
`;

const FAILURE_CODES = new Set(
    Object.values(OUTBOX_FAILURE_CODE),
);

function safeValue(value, validator) {
    try {
        return validator(value);
    } catch {
        return null;
    }
}

function safeTimestamp(value) {
    if (value === null || value === undefined) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(value)
    ) {
        return null;
    }

    return value;
}

function mapInspectionRow(row) {
    const publicId = safeValue(
        row.public_id,
        assertOutboxPublicId,
    );

    const eventType = safeValue(
        row.event_type,
        assertOutboxEventType,
    );

    const aggregateType = safeValue(
        row.aggregate_type,
        assertOutboxAggregateType,
    );

    const aggregateId = safeValue(
        row.aggregate_id,
        assertOutboxAggregateId,
    );

    const status = safeValue(
        row.status,
        assertOutboxStatus,
    );

    const attemptCount = safeValue(
        row.attempt_count,
        normalizeOutboxAttemptCount,
    );

    const failureCode =
        FAILURE_CODES.has(row.failure_code)
            ? row.failure_code
            : null;

    return Object.freeze({
        internalId: normalizeOutboxDatabaseId(
            row.internal_id,
        ),

        publicId,
        eventType,
        aggregateType,
        aggregateId,
        status,
        attemptCount,

        availableAt: safeTimestamp(
            row.available_at,
        ),

        leaseExpiresAt: safeTimestamp(
            row.lease_expires_at,
        ),

        processedAt: safeTimestamp(
            row.processed_at,
        ),

        failureCode,

        metadataValid: (
            publicId !== null &&
            eventType !== null &&
            aggregateType !== null &&
            aggregateId !== null &&
            status !== null &&
            attemptCount !== null &&
            safeTimestamp(row.available_at) !== null &&
            (
                row.failure_code === null ||
                failureCode !== null
            )
        ),
    });
}

function normalizeCount(value) {
    if (
        typeof value !== 'string' ||
        !/^\d+$/.test(value)
    ) {
        throw new Error(
            'Invalid outbox statistics result.',
        );
    }

    return BigInt(value).toString();
}

function normalizeMaximumAttempts(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > OUTBOX_LIMITS.maximumAttempts
    ) {
        throw new TypeError(
            'Invalid maximum attempt threshold.',
        );
    }

    return value;
}

function createFilterConditions({
    status,
    eventType,
    aggregateType,
    aggregateId,
    availableFrom,
    availableUntil,
    afterId,
} = {}) {
    const conditions = [];
    const parameters = [];

    if (status !== undefined) {
        conditions.push('status = ?');
        parameters.push(assertOutboxStatus(status));
    }

    if (eventType !== undefined) {
        conditions.push('BINARY event_type = BINARY ?');

        parameters.push(
            assertOutboxEventType(eventType),
        );
    }

    if (aggregateType !== undefined) {
        conditions.push(
            'BINARY aggregate_type = BINARY ?',
        );

        parameters.push(
            assertOutboxAggregateType(aggregateType),
        );
    }

    if (aggregateId !== undefined) {
        conditions.push(
            'BINARY aggregate_id = BINARY ?',
        );

        parameters.push(
            assertOutboxAggregateId(aggregateId),
        );
    }

    if (availableFrom !== undefined) {
        conditions.push('available_at >= ?');

        parameters.push(
            toOutboxSqlDate(availableFrom),
        );
    }

    if (availableUntil !== undefined) {
        conditions.push('available_at < ?');

        parameters.push(
            toOutboxSqlDate(availableUntil),
        );
    }

    if (
        availableFrom !== undefined &&
        availableUntil !== undefined &&
        availableFrom.getTime() >=
            availableUntil.getTime()
    ) {
        throw new TypeError(
            'Invalid availability date range.',
        );
    }

    if (afterId !== undefined) {
        conditions.push(
            'id > CAST(? AS UNSIGNED)',
        );

        parameters.push(
            normalizeOutboxDatabaseId(afterId),
        );
    }

    return {
        where: conditions.length
            ? `WHERE ${conditions.join(' AND ')}`
            : '',

        parameters,
    };
}

export async function listOutboxInspectionRows({
    limit = 25,
    ...filters
} = {}) {
    const pageSize =
        normalizeOutboxInspectionLimit(limit);

    const {
        where,
        parameters,
    } = createFilterConditions(filters);

    const rows = await queryRows(
        `
            SELECT ${INSPECTION_COLUMNS}
            FROM outbox_events
            ${where}
            ORDER BY id ASC
            LIMIT ?
        `,
        [
            ...parameters,
            pageSize + 1,
        ],
    );

    const hasMore = rows.length > pageSize;

    const items = rows
        .slice(0, pageSize)
        .map(mapInspectionRow);

    return Object.freeze({
        items: Object.freeze(items),

        hasMore,

        nextInternalId:
            hasMore && items.length > 0
                ? items.at(-1).internalId
                : null,
    });
}

export async function findOutboxInspectionRow(
    publicId,
) {
    const identifier =
        assertOutboxPublicId(publicId);

    const row = await queryOne(
        `
            SELECT ${INSPECTION_COLUMNS}
            FROM outbox_events
            WHERE public_id = ?
            LIMIT 1
        `,
        [identifier],
    );

    return row
        ? mapInspectionRow(row)
        : null;
}

/**
 * Counts are returned as decimal strings to preserve
 * precision for large operational inventories.
 */
export async function getOutboxInspectionStatistics({
    maxAttempts,
} = {}) {
    const threshold =
        normalizeMaximumAttempts(maxAttempts);

    const row = await queryOne(
        `
            SELECT
                CAST(COUNT(*) AS CHAR) AS total,

                CAST(COALESCE(SUM(
                    status = 'pending'
                ), 0) AS CHAR) AS pending,

                CAST(COALESCE(SUM(
                    status = 'processing'
                ), 0) AS CHAR) AS processing,

                CAST(COALESCE(SUM(
                    status = 'processed'
                ), 0) AS CHAR) AS processed,

                CAST(COALESCE(SUM(
                    status = 'failed'
                ), 0) AS CHAR) AS failed,

                CAST(COALESCE(SUM(
                    status = 'pending'
                    AND available_at <= UTC_TIMESTAMP(6)
                    AND attempt_count < ?
                ), 0) AS CHAR) AS ready_pending,

                CAST(COALESCE(SUM(
                    status = 'pending'
                    AND available_at > UTC_TIMESTAMP(6)
                    AND attempt_count < ?
                ), 0) AS CHAR) AS deferred_pending,

                CAST(COALESCE(SUM(
                    status = 'processing'
                    AND lease_expires_at <= UTC_TIMESTAMP(6)
                ), 0) AS CHAR) AS expired_leases,

                CAST(COALESCE(SUM(
                    status = 'processing'
                    AND (
                        lease_expires_at IS NULL
                        OR lease_token IS NULL
                    )
                ), 0) AS CHAR) AS malformed_leases,

                CAST(COALESCE(SUM(
                    status = 'pending'
                    AND attempt_count >= ?
                ), 0) AS CHAR) AS exhausted_pending,

                CAST(COALESCE(SUM(
                    status NOT IN (
                        'pending',
                        'processing',
                        'processed',
                        'failed'
                    )
                ), 0) AS CHAR) AS unknown_status,

                DATE_FORMAT(
                    MIN(
                        CASE
                            WHEN status = 'pending'
                            THEN available_at
                            ELSE NULL
                        END
                    ),
                    '%Y-%m-%dT%H:%i:%s.%fZ'
                ) AS oldest_pending_available_at,

                DATE_FORMAT(
                    UTC_TIMESTAMP(6),
                    '%Y-%m-%dT%H:%i:%s.%fZ'
                ) AS observed_at

            FROM outbox_events
        `,
        [
            threshold,
            threshold,
            threshold,
        ],
    );

    if (!row) {
        throw new Error(
            'Outbox statistics are unavailable.',
        );
    }

    return Object.freeze({
        total: normalizeCount(row.total),

        pending: normalizeCount(row.pending),

        processing: normalizeCount(row.processing),

        processed: normalizeCount(row.processed),

        failed: normalizeCount(row.failed),

        readyPending: normalizeCount(
            row.ready_pending,
        ),

        deferredPending: normalizeCount(
            row.deferred_pending,
        ),

        expiredLeases: normalizeCount(
            row.expired_leases,
        ),

        malformedLeases: normalizeCount(
            row.malformed_leases,
        ),

        exhaustedPending: normalizeCount(
            row.exhausted_pending,
        ),

        unknownStatus: normalizeCount(
            row.unknown_status,
        ),

        oldestPendingAvailableAt: safeTimestamp(
            row.oldest_pending_available_at,
        ),

        observedAt: safeTimestamp(
            row.observed_at,
        ),

        maximumAttempts: threshold,
    });
}