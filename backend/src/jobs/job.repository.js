import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../database/query.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../database/transaction.js';

import {
    JOB_STATUS,
    JOB_ATTEMPT_STATUS,
    JOB_FAILURE_CODE,
} from './job.constants.js';

import {
    assertJobKey,
    assertJobPublicId,
    assertWorkerId,
    assertLeaseToken,
    assertScheduleKey,
    assertJobFailureCode,
    normalizeJobDatabaseId,
    normalizeJobDate,
    normalizeJobClaimBatchSize,
    normalizeJobExecutionOptions,
    normalizeJobEnqueueInput,
    normalizeJobAttemptCount,
    normalizeJobMaxAttempts,
    normalizeJobPayload,
    serializeJobPayload,
    hasRemainingJobAttempts,
    calculateJobRetryDate,
    assertJobStatusTransition,
    assertJobAttemptTransition,
} from './job.policy.js';

/**
 * Persistent background job repository.
 *
 * All ownership-sensitive transitions are conditional.
 * Multi-table mutations are transactional.
 *
 * Execution guarantee: at least once.
 * Handlers must independently provide idempotency.
 */

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const JOB_COLUMNS = `
    id,
    public_id,
    job_key,
    job_type,
    CAST(payload_json AS CHAR CHARACTER SET utf8mb4) AS payload_json,
    status,
    priority,
    attempt_count,
    max_attempts,
    available_at,
    claimed_at,
    lease_expires_at,
    worker_id,
    lease_token,
    completed_at,
    failure_code,
    created_at,
    updated_at
`;

function requireConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }

    return connection;
}

function assertSingleMutation(result, operation) {
    if (result.affectedRows !== 1) {
        throw new Error(
            `Unexpected mutation result: ${operation}.`,
        );
    }

    return result;
}

function runTransaction(operation) {
    return withTransaction(
        operation,
        TRANSACTION_OPTIONS,
    );
}

function toSqlDate(value) {
    return normalizeJobDate(value)
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
}

function decodePayload(value) {
    if (value === null) {
        return null;
    }

    if (typeof value !== 'string') {
        throw new TypeError(
            'Serialized job payload is required.',
        );
    }

    return normalizeJobPayload(
        JSON.parse(value),
    );
}

function inspectStoredPayload(value) {
    try {
        return Object.freeze({
            payload: decodePayload(value),
            valid: true,
        });
    } catch {
        return Object.freeze({
            payload: null,
            valid: false,
        });
    }
}

function canonicalPayload(value) {
    if (Array.isArray(value)) {
        return value.map(canonicalPayload);
    }

    if (value !== null && typeof value === 'object') {
        const result = Object.create(null);

        for (const key of Object.keys(value).sort()) {
            result[key] = canonicalPayload(value[key]);
        }

        return result;
    }

    return value;
}

function samePayload(left, right) {
    return JSON.stringify(canonicalPayload(left)) ===
        JSON.stringify(canonicalPayload(right));
}

function mapJob(row) {
    if (!row) {
        return null;
    }

    const storedPayload =
        inspectStoredPayload(row.payload_json);

    return Object.freeze({
        id: normalizeJobDatabaseId(row.id),
        publicId: assertJobPublicId(row.public_id),
        jobKey: assertJobKey(row.job_key),
        jobType: row.job_type,
        payload: storedPayload.payload,
        payloadValid: storedPayload.valid,
        status: row.status,
        priority: Number(row.priority),
        attemptCount: normalizeJobAttemptCount(
            Number(row.attempt_count),
        ),
        maxAttempts: normalizeJobMaxAttempts(
            Number(row.max_attempts),
        ),
        availableAt: row.available_at,
        claimedAt: row.claimed_at,
        leaseExpiresAt: row.lease_expires_at,
        workerId: row.worker_id,
        leaseToken: row.lease_token,
        completedAt: row.completed_at,
        failureCode: row.failure_code,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    });
}

function normalizeOwnership(input) {
    return Object.freeze({
        jobId: normalizeJobDatabaseId(input.jobId),
        workerId: assertWorkerId(input.workerId),
        leaseToken: assertLeaseToken(input.leaseToken),
    });
}

async function findJobRowById(
    jobId,
    connection,
    { lock = false } = {},
) {
    if (lock) {
        requireConnection(connection);
    }

    return queryOne(
        `SELECT ${JOB_COLUMNS}
         FROM background_jobs
         WHERE id = ?
         ${lock ? 'FOR UPDATE' : ''}`,
        [normalizeJobDatabaseId(jobId)],
        connection,
    );
}

export async function findJobById(
    jobId,
    connection,
) {
    return mapJob(
        await findJobRowById(jobId, connection),
    );
}

export async function findJobByPublicId(
    publicId,
    connection,
) {
    const row = await queryOne(
        `SELECT ${JOB_COLUMNS}
         FROM background_jobs
         WHERE public_id = ?`,
        [assertJobPublicId(publicId)],
        connection,
    );

    return mapJob(row);
}

export async function findJobByKey(
    jobKey,
    connection,
) {
    const row = await queryOne(
        `SELECT ${JOB_COLUMNS}
         FROM background_jobs
         WHERE job_key = ?`,
        [assertJobKey(jobKey)],
        connection,
    );

    return mapJob(row);
}

/**
 * A duplicate key returns the existing job.
 * Existing terminal jobs are never restarted.
 */
export async function enqueueJob(
    input,
    connection,
) {
    const job = normalizeJobEnqueueInput(input);

    async function insert(executor) {
        requireConnection(executor);

        const publicId = randomUUID();

        await executeMutation(
            `INSERT INTO background_jobs (
                public_id,
                job_key,
                job_type,
                payload_json,
                status,
                priority,
                attempt_count,
                max_attempts,
                available_at
             )
             VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
             ON DUPLICATE KEY UPDATE id = id`,
            [
                publicId,
                job.jobKey,
                job.jobType,
                serializeJobPayload(job.payload),
                JOB_STATUS.PENDING,
                job.priority,
                job.maxAttempts,
                toSqlDate(job.availableAt),
            ],
            executor,
        );

        const row = await queryOne(
            `SELECT ${JOB_COLUMNS}
             FROM background_jobs
             WHERE job_key = ?
             FOR UPDATE`,
            [job.jobKey],
            executor,
        );

        if (!row) {
            throw new Error(
                'Enqueued job could not be retrieved.',
            );
        }

        const existing = mapJob(row);

        if (
            existing.payloadValid !== true ||
            existing.jobType !== job.jobType ||
            existing.priority !== job.priority ||
            existing.maxAttempts !== job.maxAttempts ||
            !samePayload(existing.payload, job.payload)
        ) {
            throw new Error(
                'Job key conflicts with existing job definition.',
            );
        }

        return Object.freeze({
            created: existing.publicId === publicId,
            job: existing,
        });
    }

    if (connection !== undefined) {
        return insert(connection);
    }

    return runTransaction(insert);
}

/**
 * Claim jobs and create attempt records in one
 * transaction. SKIP LOCKED supports multiple workers.
 */
export async function claimAvailableJobs({
    workerId,
    batchSize,
    options = {},
}) {
    const worker = assertWorkerId(workerId);
    const execution =
        normalizeJobExecutionOptions(options);

    const limit = normalizeJobClaimBatchSize(
        batchSize ?? execution.claimBatchSize,
    );

    if (!execution.enabled) {
        return Object.freeze([]);
    }

    return runTransaction(async (connection) => {
        const rows = await queryRows(
            `SELECT ${JOB_COLUMNS}
             FROM background_jobs
             WHERE status = ?
               AND available_at <= UTC_TIMESTAMP(6)
               AND attempt_count < max_attempts
             ORDER BY priority ASC,
                      available_at ASC,
                      id ASC
             LIMIT ?
             FOR UPDATE SKIP LOCKED`,
            [JOB_STATUS.PENDING, limit],
            connection,
        );

        const claimed = [];

        for (const row of rows) {
            const job = mapJob(row);

            assertJobStatusTransition(
                job.status,
                JOB_STATUS.RUNNING,
            );

            const leaseToken = randomUUID();
            const attemptNumber = job.attemptCount + 1;

            const mutation = await executeMutation(
                `UPDATE background_jobs
                 SET status = ?,
                     attempt_count = attempt_count + 1,
                     claimed_at = UTC_TIMESTAMP(6),
                     lease_expires_at = TIMESTAMPADD(
                         MICROSECOND,
                         ?,
                         UTC_TIMESTAMP(6)
                     ),
                     worker_id = ?,
                     lease_token = ?,
                     completed_at = NULL,
                     failure_code = NULL
                 WHERE id = ?
                   AND status = ?
                   AND attempt_count = ?
                   AND attempt_count < max_attempts`,
                [
                    JOB_STATUS.RUNNING,
                    execution.leaseDurationMs * 1000,
                    worker,
                    leaseToken,
                    job.id,
                    JOB_STATUS.PENDING,
                    job.attemptCount,
                ],
                connection,
            );

            assertSingleMutation(
                mutation,
                'claim job',
            );

            assertJobAttemptTransition(
                JOB_ATTEMPT_STATUS.PENDING,
                JOB_ATTEMPT_STATUS.RUNNING,
            );

            const attempt = await executeMutation(
                `INSERT INTO background_job_attempts (
                    public_id,
                    job_id,
                    attempt_number,
                    worker_id,
                    started_at,
                    status
                 )
                 VALUES (
                    ?, ?, ?, ?,
                    UTC_TIMESTAMP(6), ?
                 )`,
                [
                    randomUUID(),
                    job.id,
                    attemptNumber,
                    worker,
                    JOB_ATTEMPT_STATUS.RUNNING,
                ],
                connection,
            );

            assertSingleMutation(
                attempt,
                'create job attempt',
            );

            const updated = await findJobRowById(
                job.id,
                connection,
            );

            if (!updated) {
                throw new Error(
                    'Claimed job could not be retrieved.',
                );
            }

            claimed.push(mapJob(updated));
        }

        return Object.freeze(claimed);
    });
}

/**
 * Expired leases cannot be renewed.
 */
export async function renewJobLease(
    ownership,
    options = {},
) {
    const owner = normalizeOwnership(ownership);

    const execution =
        normalizeJobExecutionOptions(options);

    const result = await executeMutation(
        `UPDATE background_jobs
         SET lease_expires_at = TIMESTAMPADD(
             MICROSECOND,
             ?,
             UTC_TIMESTAMP(6)
         )
         WHERE id = ?
           AND status = ?
           AND worker_id = ?
           AND lease_token = ?
           AND lease_expires_at > UTC_TIMESTAMP(6)`,
        [
            execution.leaseDurationMs * 1000,
            owner.jobId,
            JOB_STATUS.RUNNING,
            owner.workerId,
            owner.leaseToken,
        ],
    );

    return result.affectedRows === 1;
}

async function lockOwnedJob(
    ownership,
    connection,
) {
    requireConnection(connection);

    return queryOne(
        `SELECT ${JOB_COLUMNS}
         FROM background_jobs
         WHERE id = ?
           AND status = ?
           AND worker_id = ?
           AND lease_token = ?
           AND lease_expires_at > UTC_TIMESTAMP(6)
         FOR UPDATE`,
        [
            ownership.jobId,
            JOB_STATUS.RUNNING,
            ownership.workerId,
            ownership.leaseToken,
        ],
        connection,
    );
}

async function finishAttempt(
    job,
    status,
    failureCode,
    connection,
) {
    requireConnection(connection);

    assertJobAttemptTransition(
        JOB_ATTEMPT_STATUS.RUNNING,
        status,
    );

    const result = await executeMutation(
        `UPDATE background_job_attempts
         SET status = ?,
             failure_code = ?,
             completed_at = UTC_TIMESTAMP(6),
             duration_ms = GREATEST(
                 0,
                 TIMESTAMPDIFF(
                     MICROSECOND,
                     started_at,
                     UTC_TIMESTAMP(6)
                 ) DIV 1000
             )
         WHERE job_id = ?
           AND attempt_number = ?
           AND worker_id = ?
           AND status = ?`,
        [
            status,
            failureCode,
            job.id,
            job.attemptCount,
            job.workerId,
            JOB_ATTEMPT_STATUS.RUNNING,
        ],
        connection,
    );

    assertSingleMutation(
        result,
        'finish job attempt',
    );
}

async function insertDeadLetter(
    job,
    failureCode,
    connection,
) {
    requireConnection(connection);

    const result = await executeMutation(
        `INSERT INTO dead_letter_jobs (
            public_id,
            job_id,
            job_type,
            payload_json,
            failure_code,
            attempt_count
         )
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            job.id,
            job.jobType,
            job.payloadValid === true
                ? serializeJobPayload(job.payload)
                : null,
            assertJobFailureCode(failureCode),
            job.attemptCount,
        ],
        connection,
    );

    assertSingleMutation(
        result,
        'insert dead-letter job',
    );
}

export async function completeJob(ownership) {
    const owner = normalizeOwnership(ownership);

    return runTransaction(async (connection) => {
        const row = await lockOwnedJob(
            owner,
            connection,
        );

        if (!row) {
            return false;
        }

        const job = mapJob(row);

        if (job.payloadValid !== true) {
            return false;
        }

        assertJobStatusTransition(
            job.status,
            JOB_STATUS.COMPLETED,
        );

        const result = await executeMutation(
            `UPDATE background_jobs
             SET status = ?,
                 completed_at = UTC_TIMESTAMP(6),
                 worker_id = NULL,
                 lease_token = NULL,
                 lease_expires_at = NULL,
                 failure_code = NULL
             WHERE id = ?
               AND status = ?
               AND worker_id = ?
               AND lease_token = ?
               AND lease_expires_at > UTC_TIMESTAMP(6)`,
            [
                JOB_STATUS.COMPLETED,
                job.id,
                JOB_STATUS.RUNNING,
                owner.workerId,
                owner.leaseToken,
            ],
            connection,
        );

        if (result.affectedRows === 0) {
            return false;
        }

        assertSingleMutation(result, 'complete job');

        await finishAttempt(
            job,
            JOB_ATTEMPT_STATUS.COMPLETED,
            null,
            connection,
        );

        return true;
    });
}

async function transitionFailedJob({
    job,
    failureCode,
    retryable,
    expired,
    execution,
    connection,
}) {
    requireConnection(connection);

    const invalidPayload =
        job.payloadValid !== true;

    const code = invalidPayload
        ? JOB_FAILURE_CODE.INVALID_PAYLOAD
        : assertJobFailureCode(failureCode);

    const shouldRetry =
        !invalidPayload &&
        retryable &&
        hasRemainingJobAttempts(
            job.attemptCount,
            job.maxAttempts,
        );

    const nextStatus = shouldRetry
        ? JOB_STATUS.PENDING
        : JOB_STATUS.FAILED;

    assertJobStatusTransition(
        job.status,
        nextStatus,
    );

    // Derive the retry delay using database time,
    // avoiding application/server clock differences.
    const databaseTime = await queryOne(
        `SELECT DATE_FORMAT(
            UTC_TIMESTAMP(6),
            '%Y-%m-%dT%H:%i:%s.%fZ'
         ) AS utc_now`,
        [],
        connection,
    );

    const now = normalizeJobDate(
        new Date(databaseTime.utc_now),
    );

    const availableAt = shouldRetry
        ? calculateJobRetryDate({
            attemptCount: job.attemptCount,
            now,
            initialDelayMs:
                execution.initialRetryDelayMs,
            maximumDelayMs:
                execution.maximumRetryDelayMs,
        })
        : now;

    const leaseCondition = expired
        ? 'lease_expires_at <= UTC_TIMESTAMP(6)'
        : 'lease_expires_at > UTC_TIMESTAMP(6)';

    const result = await executeMutation(
        `UPDATE background_jobs
         SET status = ?,
             available_at = ?,
             completed_at = CASE
                 WHEN ? = 'failed'
                 THEN UTC_TIMESTAMP(6)
                 ELSE NULL
             END,
             failure_code = ?,
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL
         WHERE id = ?
           AND status = ?
           AND worker_id = ?
           AND lease_token = ?
           AND attempt_count = ?
           AND ${leaseCondition}`,
        [
            nextStatus,
            toSqlDate(availableAt),
            nextStatus,
            code,
            job.id,
            JOB_STATUS.RUNNING,
            job.workerId,
            job.leaseToken,
            job.attemptCount,
        ],
        connection,
    );

    if (result.affectedRows === 0) {
        return Object.freeze({
            applied: false,
            status: null,
            retryScheduled: false,
        });
    }

    assertSingleMutation(
        result,
        'transition failed job',
    );

    await finishAttempt(
        job,
        expired
            ? JOB_ATTEMPT_STATUS.EXPIRED
            : JOB_ATTEMPT_STATUS.FAILED,
        code,
        connection,
    );

    if (!shouldRetry) {
        await insertDeadLetter(
            job,
            code,
            connection,
        );
    }

    return Object.freeze({
        applied: true,
        status: nextStatus,
        retryScheduled: shouldRetry,
    });
}

export async function failJob({
    jobId,
    workerId,
    leaseToken,
    failureCode = JOB_FAILURE_CODE.HANDLER_FAILED,
    retryable = true,
    options = {},
}) {
    const ownership = normalizeOwnership({
        jobId,
        workerId,
        leaseToken,
    });

    const code = assertJobFailureCode(failureCode);

    if (typeof retryable !== 'boolean') {
        throw new TypeError(
            'Retryable must be a boolean.',
        );
    }

    const execution =
        normalizeJobExecutionOptions(options);

    return runTransaction(async (connection) => {
        const row = await lockOwnedJob(
            ownership,
            connection,
        );

        if (!row) {
            return Object.freeze({
                applied: false,
                status: null,
                retryScheduled: false,
            });
        }

        return transitionFailedJob({
            job: mapJob(row),
            failureCode: code,
            retryable,
            expired: false,
            execution,
            connection,
        });
    });
}

/**
 * Recover abandoned jobs in bounded batches.
 * Expired attempts are retained for investigation.
 */
export async function recoverExpiredJobLeases({
    batchSize,
    options = {},
} = {}) {
    const execution =
        normalizeJobExecutionOptions(options);

    const limit = normalizeJobClaimBatchSize(
        batchSize ?? execution.claimBatchSize,
    );

    if (!execution.enabled) {
        return Object.freeze({
            recovered: 0,
            retried: 0,
            deadLettered: 0,
        });
    }

    return runTransaction(async (connection) => {
        const rows = await queryRows(
            `SELECT ${JOB_COLUMNS}
             FROM background_jobs
             WHERE status = ?
               AND lease_expires_at <= UTC_TIMESTAMP(6)
             ORDER BY lease_expires_at ASC, id ASC
             LIMIT ?
             FOR UPDATE SKIP LOCKED`,
            [JOB_STATUS.RUNNING, limit],
            connection,
        );

        let recovered = 0;
        let retried = 0;
        let deadLettered = 0;

        for (const row of rows) {
            const result = await transitionFailedJob({
                job: mapJob(row),
                failureCode:
                    JOB_FAILURE_CODE.LEASE_EXPIRED,
                retryable: true,
                expired: true,
                execution,
                connection,
            });

            if (!result.applied) {
                continue;
            }

            recovered += 1;

            if (result.retryScheduled) {
                retried += 1;
            } else {
                deadLettered += 1;
            }
        }

        return Object.freeze({
            recovered,
            retried,
            deadLettered,
        });
    });
}

/**
 * Running jobs cannot be cancelled through this
 * operation because their handler may be active.
 */
export async function cancelPendingJob(jobId) {
    const id = normalizeJobDatabaseId(jobId);

    assertJobStatusTransition(
        JOB_STATUS.PENDING,
        JOB_STATUS.CANCELLED,
    );

    const result = await executeMutation(
        `UPDATE background_jobs
         SET status = ?,
             completed_at = UTC_TIMESTAMP(6),
             failure_code = ?
         WHERE id = ?
           AND status = ?`,
        [
            JOB_STATUS.CANCELLED,
            JOB_FAILURE_CODE.JOB_CANCELLED,
            id,
            JOB_STATUS.PENDING,
        ],
    );

    return result.affectedRows === 1;
}

export async function listJobAttempts(jobId) {
    const id = normalizeJobDatabaseId(jobId);

    return queryRows(
        `SELECT public_id,
                attempt_number,
                worker_id,
                started_at,
                completed_at,
                status,
                failure_code,
                duration_ms
         FROM background_job_attempts
         WHERE job_id = ?
         ORDER BY attempt_number ASC
         LIMIT 20`,
        [id],
    );
}

export async function findJobScheduleByKey(
    scheduleKey,
    connection,
) {
    return queryOne(
        `SELECT id,
                public_id,
                schedule_key,
                job_type,
                schedule_expression,
                timezone,
                CAST(payload_json AS CHAR CHARACTER SET utf8mb4) AS payload_json,
                DATE_FORMAT(
                    next_run_at,
                    '%Y-%m-%dT%H:%i:%s.%fZ'
                ) AS next_run_at,
                DATE_FORMAT(
                    last_run_at,
                    '%Y-%m-%dT%H:%i:%s.%fZ'
                ) AS last_run_at,
                is_active
         FROM job_schedules
         WHERE schedule_key = ?`,
        [assertScheduleKey(scheduleKey)],
        connection,
    );
}

/**
 * The caller must keep the same transaction open
 * while enqueueing jobs and advancing schedules.
 */
export async function lockDueJobSchedules(
    batchSize,
    connection,
) {
    requireConnection(connection);

    const limit = normalizeJobClaimBatchSize(batchSize);

    return queryRows(
        `SELECT id,
                public_id,
                schedule_key,
                job_type,
                schedule_expression,
                timezone,
                CAST(payload_json AS CHAR CHARACTER SET utf8mb4) AS payload_json,
                DATE_FORMAT(
                    next_run_at,
                    '%Y-%m-%dT%H:%i:%s.%fZ'
                ) AS next_run_at,
                DATE_FORMAT(
                    last_run_at,
                    '%Y-%m-%dT%H:%i:%s.%fZ'
                ) AS last_run_at,
                is_active
         FROM job_schedules
         WHERE is_active = 1
           AND next_run_at IS NOT NULL
           AND next_run_at <= UTC_TIMESTAMP(6)
         ORDER BY next_run_at ASC, id ASC
         LIMIT ?
         FOR UPDATE SKIP LOCKED`,
        [limit],
        connection,
    );
}

export async function advanceJobSchedule({
    scheduleId,
    expectedRunAt,
    nextRunAt,
    connection,
}) {
    requireConnection(connection);

    const id = normalizeJobDatabaseId(scheduleId);

    const expected = normalizeJobDate(expectedRunAt);
    const next = normalizeJobDate(nextRunAt);

    if (next.getTime() <= expected.getTime()) {
        throw new RangeError(
            'Next schedule occurrence must advance.',
        );
    }

    const result = await executeMutation(
        `UPDATE job_schedules
         SET last_run_at = next_run_at,
             next_run_at = ?
         WHERE id = ?
           AND is_active = 1
           AND next_run_at = ?
           AND next_run_at <= UTC_TIMESTAMP(6)`,
        [
            toSqlDate(next),
            id,
            toSqlDate(expected),
        ],
        connection,
    );

    return result.affectedRows === 1;
}
