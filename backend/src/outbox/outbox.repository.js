import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../database/index.js';

import {
    OUTBOX_STATUS,
    OUTBOX_FAILURE_CODE,
    OUTBOX_ACTIVATION_POLICY,
} from './outbox.constants.js';

import {
    assertOutboxPublicId,
    assertOutboxEventType,
    assertOutboxAggregateType,
    assertOutboxAggregateId,
    assertOutboxStatus,
    assertOutboxFailureCode,
    normalizeOutboxDatabaseId,
    normalizeOutboxAttemptCount,
    normalizeOutboxClaimBatchSize,
    normalizeOutboxInspectionLimit,
    normalizeOutboxPublication,
    normalizeOutboxOwnership,
    normalizeOutboxExecutionOptions,
    serializeOutboxPayload,
    decodeOutboxPayload,
    calculateOutboxRetryDelayMs,
    toOutboxSqlDate,
} from './outbox.policy.js';

const EVENT_COLUMNS = `
    CAST(id AS CHAR) AS id,
    public_id,
    event_type,
    aggregate_type,
    aggregate_id,
    CAST(payload_json AS CHAR CHARACTER SET utf8mb4)
        AS payload_json,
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
    lease_token,
    DATE_FORMAT(
        processed_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS processed_at,
    failure_code
`;

function requireConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'An originating transaction connection is required.',
        );
    }

    return connection;
}

function runTransaction(operation) {
    return withTransaction(operation, {
        isolationLevel:
            TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
    });
}

function inspectPayload(value) {
    try {
        return {
            payload: decodeOutboxPayload(value),
            payloadValid: true,
        };
    } catch {
        return {
            payload: null,
            payloadValid: false,
        };
    }
}

function mapEvent(row) {
    if (!row) {
        return null;
    }

    const inspected = inspectPayload(row.payload_json);

    return Object.freeze({
        id: normalizeOutboxDatabaseId(row.id),

        publicId: assertOutboxPublicId(row.public_id),

        eventType: row.event_type,
        aggregateType: row.aggregate_type,
        aggregateId: row.aggregate_id,

        payload: inspected.payload,
        payloadValid: inspected.payloadValid,

        status: assertOutboxStatus(row.status),

        attemptCount:
            normalizeOutboxAttemptCount(row.attempt_count),

        availableAt: row.available_at,
        leaseExpiresAt: row.lease_expires_at ?? null,
        leaseToken: row.lease_token ?? null,
        processedAt: row.processed_at ?? null,
        failureCode: row.failure_code ?? null,
    });
}

async function findById(eventId, connection) {
    const row = await queryOne(
        `
        SELECT ${EVENT_COLUMNS}
        FROM outbox_events
        WHERE id = CAST(? AS UNSIGNED)
        `,
        [normalizeOutboxDatabaseId(eventId)],
        connection,
    );

    return mapEvent(row);
}

export async function findOutboxEventByPublicId(
    publicId,
    connection,
) {
    const row = await queryOne(
        `
        SELECT ${EVENT_COLUMNS}
        FROM outbox_events
        WHERE public_id = ?
        `,
        [assertOutboxPublicId(publicId)],
        connection,
    );

    return mapEvent(row);
}

/**
 * Requires a transaction already opened by the caller.
 *
 * Connection shape validation cannot prove that the
 * connection currently owns an active transaction.
 */
export async function insertOutboxEvent(input, connection) {
    if (!OUTBOX_ACTIVATION_POLICY.publicationReady) {
        throw new Error('Outbox publication is not authorized.');
    }

    const executor = requireConnection(connection);

    const event = normalizeOutboxPublication(input);

    const serialized = serializeOutboxPayload(event.payload);

    const mutation = await executeMutation(
        `
        INSERT INTO outbox_events (
            public_id,
            event_type,
            aggregate_type,
            aggregate_id,
            payload_json,
            status,
            attempt_count,
            available_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        ON DUPLICATE KEY UPDATE id = id
        `,
        [
            event.publicId,
            event.eventType,
            event.aggregateType,
            event.aggregateId,
            serialized,
            OUTBOX_STATUS.PENDING,
            toOutboxSqlDate(event.availableAt),
        ],
        executor,
    );

    const row = await queryOne(
        `
        SELECT ${EVENT_COLUMNS}
        FROM outbox_events
        WHERE public_id = ?
        FOR UPDATE
        `,
        [event.publicId],
        executor,
    );

    const existing = mapEvent(row);

    if (
        !existing ||
        !existing.payloadValid ||
        existing.eventType !== event.eventType ||
        existing.aggregateType !== event.aggregateType ||
        existing.aggregateId !== event.aggregateId ||
        serializeOutboxPayload(existing.payload) !== serialized
    ) {
        throw new Error('Outbox event identity conflict.');
    }

    // MySQL affectedRows can vary with CLIENT_FOUND_ROWS.
    // Do not infer creation versus duplication from it.
    return Object.freeze({
        event: existing,
        affectedRows: mutation.affectedRows,
    });
}

export async function claimOutboxEvents({
    batchSize,
    options = {},
} = {}) {
    const execution = normalizeOutboxExecutionOptions(options);

    if (!execution.enabled) {
        return Object.freeze([]);
    }

    const limit = Math.min(
        normalizeOutboxClaimBatchSize(batchSize),
        execution.concurrency,
    );

    return runTransaction(async (connection) => {
        const rows = await queryRows(
            `
            SELECT CAST(id AS CHAR) AS id
            FROM outbox_events
            WHERE status = ?
              AND available_at <= UTC_TIMESTAMP(6)
              AND attempt_count < ?
            ORDER BY available_at ASC, id ASC
            LIMIT ?
            FOR UPDATE SKIP LOCKED
            `,
            [
                OUTBOX_STATUS.PENDING,
                execution.maxAttempts,
                limit,
            ],
            connection,
        );

        const claimed = [];

        for (const row of rows) {
            const eventId = normalizeOutboxDatabaseId(row.id);
            const leaseToken = randomUUID();

            const result = await executeMutation(
                `
                UPDATE outbox_events
                SET status = ?,
                    attempt_count = attempt_count + 1,
                    lease_token = ?,
                    lease_expires_at = TIMESTAMPADD(
                        MICROSECOND,
                        ?,
                        UTC_TIMESTAMP(6)
                    ),
                    failure_code = NULL
                WHERE id = CAST(? AS UNSIGNED)
                  AND status = ?
                  AND available_at <= UTC_TIMESTAMP(6)
                  AND attempt_count < ?
                `,
                [
                    OUTBOX_STATUS.PROCESSING,
                    leaseToken,
                    execution.leaseDurationMs * 1000,
                    eventId,
                    OUTBOX_STATUS.PENDING,
                    execution.maxAttempts,
                ],
                connection,
            );

            if (result.affectedRows !== 1) {
                throw new Error('Outbox claim transition failed.');
            }

            const event = await findById(eventId, connection);

            if (!event || event.leaseToken !== leaseToken) {
                throw new Error('Outbox claim ownership mismatch.');
            }

            claimed.push(event);
        }

        return Object.freeze(claimed);
    });
}

export async function renewOutboxLease(
    ownership,
    options = {},
) {
    const execution = normalizeOutboxExecutionOptions(options);

    if (!execution.enabled) {
        return false;
    }

    const owner = normalizeOutboxOwnership(ownership);

    const result = await executeMutation(
        `
        UPDATE outbox_events
        SET lease_expires_at = GREATEST(
            lease_expires_at,
            TIMESTAMPADD(
                MICROSECOND,
                ?,
                UTC_TIMESTAMP(6)
            )
        )
        WHERE id = CAST(? AS UNSIGNED)
          AND status = ?
          AND BINARY lease_token = BINARY ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            execution.leaseDurationMs * 1000,
            owner.eventId,
            OUTBOX_STATUS.PROCESSING,
            owner.leaseToken,
        ],
    );

    return result.affectedRows === 1;
}

async function lockOwnedEvent(owner, connection) {
    const row = await queryOne(
        `
        SELECT ${EVENT_COLUMNS}
        FROM outbox_events
        WHERE id = CAST(? AS UNSIGNED)
          AND status = ?
          AND BINARY lease_token = BINARY ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
        FOR UPDATE
        `,
        [
            owner.eventId,
            OUTBOX_STATUS.PROCESSING,
            owner.leaseToken,
        ],
        connection,
    );

    return mapEvent(row);
}

export async function completeOutboxEvent(
    ownership,
    options = {},
) {
    const execution = normalizeOutboxExecutionOptions(options);

    if (!execution.enabled) {
        return false;
    }

    const owner = normalizeOutboxOwnership(ownership);

    return runTransaction(async (connection) => {
        const event = await lockOwnedEvent(owner, connection);

        if (!event || !event.payloadValid) {
            return false;
        }

        assertOutboxEventType(event.eventType);
        assertOutboxAggregateType(event.aggregateType);
        assertOutboxAggregateId(event.aggregateId);

        const result = await executeMutation(
            `
            UPDATE outbox_events
            SET status = ?,
                processed_at = UTC_TIMESTAMP(6),
                lease_token = NULL,
                lease_expires_at = NULL,
                failure_code = NULL
            WHERE id = CAST(? AS UNSIGNED)
              AND status = ?
              AND BINARY lease_token = BINARY ?
              AND lease_expires_at > UTC_TIMESTAMP(6)
            `,
            [
                OUTBOX_STATUS.PROCESSED,
                owner.eventId,
                OUTBOX_STATUS.PROCESSING,
                owner.leaseToken,
            ],
            connection,
        );

        return result.affectedRows === 1;
    });
}

async function transitionFailure({
    event,
    failureCode,
    retryable,
    execution,
    expired,
    connection,
}) {
    const retry =
        retryable &&
        event.payloadValid &&
        event.attemptCount < execution.maxAttempts;

    const nextStatus = retry
        ? OUTBOX_STATUS.PENDING
        : OUTBOX_STATUS.FAILED;

    const delayMs = retry
        ? calculateOutboxRetryDelayMs(
            event.attemptCount,
            execution,
        )
        : 0;

    const expirationPredicate = expired
        ? 'lease_expires_at <= UTC_TIMESTAMP(6)'
        : 'lease_expires_at > UTC_TIMESTAMP(6)';

    const result = await executeMutation(
        `
        UPDATE outbox_events
        SET status = ?,
            failure_code = ?,
            available_at = CASE
                WHEN ? = 'pending'
                THEN TIMESTAMPADD(
                    MICROSECOND,
                    ?,
                    UTC_TIMESTAMP(6)
                )
                ELSE available_at
            END,
            lease_token = NULL,
            lease_expires_at = NULL
        WHERE id = CAST(? AS UNSIGNED)
          AND status = ?
          AND BINARY lease_token = BINARY ?
          AND ${expirationPredicate}
        `,
        [
            nextStatus,
            assertOutboxFailureCode(failureCode),
            nextStatus,
            delayMs * 1000,
            event.id,
            OUTBOX_STATUS.PROCESSING,
            event.leaseToken,
        ],
        connection,
    );

    return Object.freeze({
        applied: result.affectedRows === 1,
        status: result.affectedRows === 1
            ? nextStatus
            : null,
        retryScheduled:
            result.affectedRows === 1 && retry,
    });
}

export async function failOutboxEvent({
    eventId,
    leaseToken,
    failureCode = OUTBOX_FAILURE_CODE.HANDLER_FAILED,
    retryable = true,
    options = {},
}) {
    const execution = normalizeOutboxExecutionOptions(options);

    const owner = normalizeOutboxOwnership({
        eventId,
        leaseToken,
    });

    const code = assertOutboxFailureCode(failureCode);

    if (typeof retryable !== 'boolean') {
        throw new TypeError('Invalid outbox retry flag.');
    }

    const notApplied = Object.freeze({
        applied: false,
        status: null,
        retryScheduled: false,
    });

    if (!execution.enabled) {
        return notApplied;
    }

    return runTransaction(async (connection) => {
        const event = await lockOwnedEvent(owner, connection);

        if (!event) {
            return notApplied;
        }

        const permanentFailure = [
            OUTBOX_FAILURE_CODE.INVALID_PAYLOAD,
            OUTBOX_FAILURE_CODE.INVALID_EVENT,
            OUTBOX_FAILURE_CODE.HANDLER_NOT_REGISTERED,
            OUTBOX_FAILURE_CODE.ATTEMPTS_EXHAUSTED,
        ].includes(code);

        return transitionFailure({
            event,
            failureCode: event.payloadValid
                ? code
                : OUTBOX_FAILURE_CODE.INVALID_PAYLOAD,
            retryable: retryable && !permanentFailure,
            execution,
            expired: false,
            connection,
        });
    });
}

export async function recoverExpiredOutboxLeases({
    batchSize,
    options = {},
} = {}) {
    const execution = normalizeOutboxExecutionOptions(options);

    if (!execution.enabled) {
        return Object.freeze({
            recovered: 0,
            retried: 0,
            failed: 0,
        });
    }

    const limit = normalizeOutboxClaimBatchSize(batchSize);

    return runTransaction(async (connection) => {
        const rows = await queryRows(
            `
            SELECT ${EVENT_COLUMNS}
            FROM outbox_events
            WHERE status = ?
              AND lease_expires_at <= UTC_TIMESTAMP(6)
              AND lease_token IS NOT NULL
            ORDER BY lease_expires_at ASC, id ASC
            LIMIT ?
            FOR UPDATE SKIP LOCKED
            `,
            [OUTBOX_STATUS.PROCESSING, limit],
            connection,
        );

        let recovered = 0;
        let retried = 0;
        let failed = 0;

        for (const row of rows) {
            const event = mapEvent(row);

            const result = await transitionFailure({
                event,
                failureCode: event.payloadValid
                    ? OUTBOX_FAILURE_CODE.LEASE_EXPIRED
                    : OUTBOX_FAILURE_CODE.INVALID_PAYLOAD,
                retryable: event.payloadValid,
                execution,
                expired: true,
                connection,
            });

            if (!result.applied) {
                continue;
            }

            recovered++;

            if (result.retryScheduled) {
                retried++;
            } else {
                failed++;
            }
        }

        return Object.freeze({
            recovered,
            retried,
            failed,
        });
    });
}

/**
 * Reconcile pending records that exceed the current
 * configured attempt limit.
 */
export async function reconcileExhaustedOutboxEvents({
    batchSize,
    options = {},
} = {}) {
    const execution = normalizeOutboxExecutionOptions(options);

    if (!execution.enabled) {
        return 0;
    }

    const limit = normalizeOutboxClaimBatchSize(batchSize);

    return runTransaction(async (connection) => {
        const rows = await queryRows(
            `
            SELECT CAST(id AS CHAR) AS id
            FROM outbox_events
            WHERE status = ?
              AND attempt_count >= ?
            ORDER BY id ASC
            LIMIT ?
            FOR UPDATE SKIP LOCKED
            `,
            [
                OUTBOX_STATUS.PENDING,
                execution.maxAttempts,
                limit,
            ],
            connection,
        );

        let failed = 0;

        for (const row of rows) {
            const result = await executeMutation(
                `
                UPDATE outbox_events
                SET status = ?,
                    failure_code = ?,
                    lease_token = NULL,
                    lease_expires_at = NULL
                WHERE id = CAST(? AS UNSIGNED)
                  AND status = ?
                  AND attempt_count >= ?
                `,
                [
                    OUTBOX_STATUS.FAILED,
                    OUTBOX_FAILURE_CODE.ATTEMPTS_EXHAUSTED,
                    normalizeOutboxDatabaseId(row.id),
                    OUTBOX_STATUS.PENDING,
                    execution.maxAttempts,
                ],
                connection,
            );

            failed += result.affectedRows;
        }

        return failed;
    });
}

/**
 * Internal inspection only.
 *
 * Payloads, lease tokens and internal database IDs
 * are intentionally excluded from this projection.
 */
export async function listOutboxEventSummaries({
    status,
    limit = 25,
    afterId,
} = {}) {
    const pageSize = normalizeOutboxInspectionLimit(limit);

    const predicates = [];
    const parameters = [];

    if (status !== undefined) {
        predicates.push('status = ?');
        parameters.push(assertOutboxStatus(status));
    }

    if (afterId !== undefined) {
        predicates.push('id > CAST(? AS UNSIGNED)');
        parameters.push(normalizeOutboxDatabaseId(afterId));
    }

    const where = predicates.length > 0
        ? `WHERE ${predicates.join(' AND ')}`
        : '';

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS cursor_id,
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
                processed_at,
                '%Y-%m-%dT%H:%i:%s.%fZ'
            ) AS processed_at,
            failure_code
        FROM outbox_events
        ${where}
        ORDER BY id ASC
        LIMIT ?
        `,
        [...parameters, pageSize + 1],
    );

    const hasMore = rows.length > pageSize;
    const page = rows.slice(0, pageSize);

    return Object.freeze({
        items: Object.freeze(
            page.map((row) => Object.freeze({
                publicId: assertOutboxPublicId(row.public_id),
                eventType: row.event_type,
                aggregateType: row.aggregate_type,
                aggregateId: row.aggregate_id,
                status: assertOutboxStatus(row.status),
                attemptCount:
                    normalizeOutboxAttemptCount(row.attempt_count),
                availableAt: row.available_at,
                processedAt: row.processed_at ?? null,
                failureCode: row.failure_code ?? null,
            })),
        ),

        hasMore,

        nextCursor: hasMore
            ? normalizeOutboxDatabaseId(
                page[page.length - 1].cursor_id,
            )
            : null,
    });
}
