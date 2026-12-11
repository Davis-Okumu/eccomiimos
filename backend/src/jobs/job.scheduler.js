import {
    createHash,
} from 'node:crypto';

import {
    setTimeout as delay,
} from 'node:timers/promises';

import {
    withTransaction,
} from '../database/transaction.js';

import {
    assertScheduleKey,
    assertJobType,
    normalizeJobDatabaseId,
    normalizeJobDate,
    normalizeJobPayload,
    normalizeJobExecutionOptions,
} from './job.policy.js';

import {
    lockDueJobSchedules,
    advanceJobSchedule,
} from './job.repository.js';

/**
 * Database-backed schedule coordinator.
 *
 * Schedule expressions must be resolved by an
 * explicitly configured schedule resolver.
 *
 * No schedule is created automatically.
 * No background work begins during import.
 */

function readScheduleDate(value) {
    if (typeof value !== 'string') {
        throw new TypeError(
            'Invalid schedule date.',
        );
    }

    const match = value.match(
        /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z?$/,
    );

    if (!match) {
        throw new TypeError(
            'Unsupported schedule date format.',
        );
    }

    const fraction = match[3] ?? '';

    if (/[1-9]/.test(fraction.slice(3))) {
        throw new RangeError(
            'Sub-millisecond schedule precision is unsupported.',
        );
    }

    const milliseconds =
        fraction.padEnd(3, '0').slice(0, 3);

    const expected =
        `${match[1]}T${match[2]}.${milliseconds}Z`;

    const date = normalizeJobDate(
        new Date(expected),
    );

    if (date.toISOString() !== expected) {
        throw new RangeError(
            'Invalid calendar schedule timestamp.',
        );
    }

    return date;
}

function readSchedulePayload(value) {
    if (value === null) {
        return null;
    }

    if (typeof value !== 'string') {
        throw new TypeError(
            'Serialized schedule payload is required.',
        );
    }

    return normalizeJobPayload(
        JSON.parse(value),
    );
}

/**
 * A fixed-length deterministic occurrence key.
 *
 * The same schedule and occurrence produce
 * the same background job key.
 */
export function createScheduledJobKey({
    scheduleKey,
    occurrence,
}) {
    const key = assertScheduleKey(scheduleKey);

    const date = normalizeJobDate(occurrence);

    const digest = createHash('sha256')
        .update(key)
        .update('\n')
        .update(date.toISOString())
        .digest('hex');

    return `schedule:${digest}`;
}

function normalizeSchedule(row) {
    if (!row || Number(row.is_active) !== 1) {
        throw new TypeError(
            'An active schedule is required.',
        );
    }

    if (
        typeof row.schedule_expression !== 'string' ||
        row.schedule_expression.length === 0 ||
        row.schedule_expression.length > 100
    ) {
        throw new TypeError(
            'Invalid schedule expression.',
        );
    }

    if (
        typeof row.timezone !== 'string' ||
        row.timezone.length === 0 ||
        row.timezone.length > 64
    ) {
        throw new TypeError(
            'Invalid schedule timezone.',
        );
    }

    new Intl.DateTimeFormat('en', {
        timeZone: row.timezone,
    });

    return Object.freeze({
        id: normalizeJobDatabaseId(row.id),
        scheduleKey: assertScheduleKey(
            row.schedule_key,
        ),
        jobType: assertJobType(row.job_type),
        expression: row.schedule_expression,
        timezone: row.timezone,
        payload: readSchedulePayload(
            row.payload_json,
        ),
        occurrence: readScheduleDate(
            row.next_run_at,
        ),
    });
}

export function createJobScheduler({
    jobService,
    resolveNextOccurrence,
    runCampaignRecoveryPass = null,
    options = {},
    onEvent = () => {},
}) {
    if (
        !jobService ||
        typeof jobService.submit !== 'function' ||
        typeof jobService.getState !== 'function'
    ) {
        throw new TypeError(
            'A valid job service is required.',
        );
    }

    if (typeof resolveNextOccurrence !== 'function') {
        throw new TypeError(
            'An explicit schedule resolver is required.',
        );
    }

    if (typeof onEvent !== 'function') {
        throw new TypeError(
            'Invalid scheduler event callback.',
        );
    }

    if (
        runCampaignRecoveryPass !== null &&
        typeof runCampaignRecoveryPass !== 'function'
    ) {
        throw new TypeError(
            'Invalid campaign recovery scheduling callback.',
        );
    }

    const execution =
        normalizeJobExecutionOptions(options);

    let running = false;
    let stopping = false;
    let cycleInProgress = false;
    let controller = null;
    let loopPromise = null;

    function emit(event) {
        try {
            const result = onEvent(
                Object.freeze(event),
            );

            Promise.resolve(result).catch(() => {});
        } catch {
            // Observability must not interrupt transactions.
        }
    }

    async function runOnce() {
        const serviceState = jobService.getState();

        if (
            !execution.enabled ||
            stopping ||
            cycleInProgress ||
            !serviceState.enabled ||
            !serviceState.accepting ||
            !serviceState.registrySealed
        ) {
            return Object.freeze({
                processed: 0,
                created: 0,
                duplicates: 0,
                skipped: true,
            });
        }

        cycleInProgress = true;

        try {
            if (
                runCampaignRecoveryPass &&
                !stopping &&
                !controller?.signal.aborted
            ) {
                try {
                    const recovery =
                        await runCampaignRecoveryPass({
                            signal: controller?.signal,
                        });

                    emit({
                        type: 'campaign_recovery_scheduling_pass',
                        executed: recovery?.executed === true,
                        enqueuedCount:
                            recovery?.enqueuedCount ?? 0,
                        reconciledCount:
                            recovery?.reconciledCount ?? 0,
                        failedCount:
                            recovery?.failedCount ?? 0,
                        terminalFailedCount:
                            recovery?.terminalFailedCount ?? 0,
                        stopped:
                            recovery?.stopped === true,
                    });
                } catch {
                    emit({
                        type: 'campaign_recovery_scheduling_failed',
                        failureCode: 'RECOVERY_SCHEDULING_FAILED',
                    });
                }
            }

            if (
                stopping ||
                controller?.signal.aborted ||
                !jobService.getState().accepting
            ) {
                return Object.freeze({
                    processed: 0,
                    created: 0,
                    duplicates: 0,
                    skipped: true,
                });
            }

            const result = await withTransaction(
                async (connection) => {
                    const rows = await lockDueJobSchedules(
                        execution.claimBatchSize,
                        connection,
                    );

                    let processed = 0;
                    let created = 0;
                    let duplicates = 0;
                    let invalidSchedules = 0;

                    for (const row of rows) {
                        if (stopping) {
                            break;
                        }

                        let schedule;
                        let expectedRunAt;
                        let nextRunAt;

                        try {
                            schedule = normalizeSchedule(row);

                            expectedRunAt = normalizeJobDate(
                                schedule.occurrence,
                            );

                            nextRunAt = normalizeJobDate(
                                await resolveNextOccurrence(
                                    Object.freeze({
                                        scheduleKey:
                                            schedule.scheduleKey,
                                        expression:
                                            schedule.expression,
                                        timezone:
                                            schedule.timezone,
                                        occurrence:
                                            new Date(
                                                expectedRunAt.getTime(),
                                            ),
                                    }),
                                ),
                            );

                            if (
                                nextRunAt.getTime() <=
                                expectedRunAt.getTime()
                            ) {
                                throw new RangeError(
                                    'Schedule occurrence must advance.',
                                );
                            }
                        } catch {
                            invalidSchedules++;

                            continue;
                        }

                        if (
                            stopping ||
                            !jobService.getState().accepting
                        ) {
                            break;
                        }

                        const jobKey =
                            createScheduledJobKey({
                                scheduleKey:
                                    schedule.scheduleKey,
                                occurrence:
                                    expectedRunAt,
                            });

                        const submitted =
                            await jobService.submit(
                                {
                                    jobKey,
                                    jobType:
                                        schedule.jobType,
                                    payload:
                                        schedule.payload,
                                    availableAt:
                                        expectedRunAt,
                                },
                                connection,
                            );

                        const advanced =
                            await advanceJobSchedule({
                                scheduleId: schedule.id,
                                expectedRunAt,
                                nextRunAt,
                                connection,
                            });

                        if (!advanced) {
                            throw new Error(
                                'Schedule advancement conflict.',
                            );
                        }

                        processed++;

                        if (submitted.created) {
                            created++;
                        } else {
                            duplicates++;
                        }
                    }

                    return Object.freeze({
                        processed,
                        created,
                        duplicates,
                        invalidSchedules,
                        skipped: false,
                    });
                },
            );

            emit({
                type: 'scheduler_cycle_completed',
                ...result,
            });

            return result;
        } finally {
            cycleInProgress = false;
        }
    }

    async function runLoop(signal) {
        while (!signal.aborted && !stopping) {
            try {
                await runOnce();
            } catch {
                emit({
                    type: 'scheduler_cycle_failed',
                    code: 'SCHEDULER_CYCLE_FAILED',
                });
            }

            if (signal.aborted || stopping) {
                break;
            }

            try {
                await delay(
                    execution.schedulerIntervalMs,
                    undefined,
                    { signal },
                );
            } catch (error) {
                if (!signal.aborted) {
                    throw error;
                }
            }
        }
    }

    function start() {
        if (!execution.enabled) {
            return false;
        }

        if (running || stopping || cycleInProgress) {
            return false;
        }

        const state = jobService.getState();

        if (
            !state.enabled ||
            !state.accepting ||
            !state.registrySealed
        ) {
            throw new Error(
                'Job service is not ready.',
            );
        }

        controller = new AbortController();
        running = true;

        loopPromise = runLoop(
            controller.signal,
        )
            .catch(() => {
                emit({
                    type: 'scheduler_loop_failed',
                    code: 'SCHEDULER_LOOP_FAILED',
                });
            })
            .finally(() => {
                running = false;
            });

        emit({
            type: 'scheduler_started',
        });

        return true;
    }

    async function stop() {
        stopping = true;

        controller?.abort();

        const deadline =
            performance.now() +
            execution.shutdownTimeoutMs;

        while (running || cycleInProgress) {
            const remaining =
                deadline - performance.now();

            if (remaining <= 0) {
                emit({
                    type: 'scheduler_shutdown_timeout',
                    code: 'SCHEDULER_SHUTDOWN_TIMEOUT',
                });

                return false;
            }

            await delay(Math.min(25, remaining));
        }

        emit({
            type: 'scheduler_stopped',
        });

        return true;
    }

    function getState() {
        return Object.freeze({
            enabled: execution.enabled,
            running,
            stopping,
            cycleInProgress,
        });
    }

    return Object.freeze({
        start,
        stop,
        runOnce,
        getState,
    });
}
