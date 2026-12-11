import {
    persistUndispatchedTerminalOutcome,
} from './delivery.terminal.repository.js';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
    assertDeliveryPublicId,
    assertSingleMutation,
} from './delivery.repository.js';

import {
    assertDeliveryActivationAllowed,
    assertDeliveryTransition,
} from './delivery.policy.js';

import {
    lockLatestDispatchRecord,
} from './delivery.dispatch.repository.js';

export async function lockExpiredDeliveryJob(
    jobPublicId,
    connection,
) {
    requireDeliveryTransaction(connection);
    assertDeliveryPublicId(jobPublicId);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            status,
            attempt_count,
            max_attempts,
            expires_at,
            dispatch_started_at,
            expires_at <= UTC_TIMESTAMP(6) AS is_expired,
            CAST(lease_version AS CHAR) AS lease_version
        FROM communication_delivery_jobs
        WHERE public_id = ?
          AND status IN ('leased', 'dispatching')
          AND lease_expires_at <= UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [jobPublicId],
        connection,
    );

    if (rows.length > 1) {
        throw new Error('Unexpected expired job cardinality.');
    }

    return rows[0] ?? null;
}

export async function persistExpiredDispatchUncertainty(
    jobPublicId,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const job = await lockExpiredDeliveryJob(
        jobPublicId,
        connection,
    );

    if (!job || job.status !== 'dispatching') {
        return Object.freeze({
            changed: false,
            retryAllowed: false,
        });
    }

    const dispatch = await lockLatestDispatchRecord(
        job.internal_id,
        connection,
    );

    if (
        !dispatch ||
        dispatch.status !== 'dispatching' ||
        dispatch.lease_version !== job.lease_version ||
        Number(dispatch.attempt_number) !==
            Number(job.attempt_count)
    ) {
        throw new Error(
            'Expired dispatch history requires manual reconciliation.',
        );
    }

    assertDeliveryTransition('dispatching', 'uncertain');

    const recordResult = await executeMutation(
        `
        UPDATE communication_dispatch_records
        SET
            status = 'uncertain',
            retry_safe = 0,
            failure_code = 'LEASE_EXPIRED'
        WHERE id = ?
          AND delivery_job_id = ?
          AND status = 'dispatching'
          AND lease_version = ?
        `,
        [
            dispatch.internal_id,
            job.internal_id,
            job.lease_version,
        ],
        connection,
    );

    assertSingleMutation(recordResult);

    const jobResult = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET
            status = 'uncertain',
            lease_owner = NULL,
            lease_token = NULL,
            leased_at = NULL,
            lease_expires_at = NULL,
            last_failure_code = 'LEASE_EXPIRED'
        WHERE id = ?
          AND status = 'dispatching'
          AND lease_version = ?
          AND lease_expires_at <= UTC_TIMESTAMP(6)
        `,
        [
            job.internal_id,
            job.lease_version,
        ],
        connection,
    );

    assertSingleMutation(jobResult);

    return Object.freeze({
        changed: true,
        status: 'uncertain',
        retryAllowed: false,
    });
}

/**
 * Recover a prepared attempt without provider dispatch.
 *
 * Requires an existing transaction. Preserves attempt
 * history and never automatically retries uncertain
 * provider outcomes.
 */
export async function persistExpiredPreparedAttempt(
    jobPublicId,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);
    assertDeliveryPublicId(jobPublicId);

    const job = await lockExpiredDeliveryJob(
        jobPublicId,
        connection,
    );

    if (!job || job.status !== 'leased') {
        return Object.freeze({
            changed: false,
            outcome: 'skipped',
            retryAllowed: false,
        });
    }

    const dispatch = await lockLatestDispatchRecord(
        job.internal_id,
        connection,
    );

    const attemptCount = Number(job.attempt_count);
    const maxAttempts = Number(job.max_attempts);

    if (
        !Number.isSafeInteger(attemptCount) ||
        !Number.isSafeInteger(maxAttempts) ||
        attemptCount < 1 ||
        maxAttempts < 1 ||
        maxAttempts > 20 ||
        attemptCount > maxAttempts
    ) {
        throw new Error(
            'Invalid prepared delivery attempt limits.',
        );
    }

    if (
        !dispatch ||
        dispatch.status !== 'prepared' ||
        job.dispatch_started_at !== null ||
        dispatch.dispatch_started_at !== null ||
        dispatch.provider_message_id !== null ||
        dispatch.provider_responded_at !== null ||
        dispatch.resolved_at !== null ||
        dispatch.lease_version !== job.lease_version ||
        Number(dispatch.attempt_number) !== attemptCount
    ) {
        return Object.freeze({
            changed: false,
            outcome: 'manual_reconciliation',
            retryAllowed: false,
        });
    }

    const delaySeconds = Math.min(
        3600,
        30 * (2 ** Math.min(attemptCount - 1, 16)),
    );

    const timing = await queryRows(
        `
        SELECT
            expires_at <= UTC_TIMESTAMP(6)
                AS is_expired,
            expires_at > TIMESTAMPADD(
                SECOND, ?, UTC_TIMESTAMP(6)
            ) AS retry_window_available
        FROM communication_delivery_jobs
        WHERE id = ?
          AND status = 'leased'
          AND lease_version = ?
          AND lease_expires_at <= UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [
            delaySeconds,
            job.internal_id,
            job.lease_version,
        ],
        connection,
    );

    if (timing.length !== 1) {
        throw new Error(
            'Prepared recovery timing unavailable.',
        );
    }

    const expired =
        Number(timing[0].is_expired) === 1;

    const exhausted =
        attemptCount >= maxAttempts;

    const retryWindowAvailable =
        Number(timing[0].retry_window_available) === 1;

    if (expired || exhausted) {
        return persistUndispatchedTerminalOutcome(
            jobPublicId,
            connection,
        );
    }

    /*
     * A retry window that is too short is not evidence
     * that the delivery has already expired.
     */
    if (!retryWindowAvailable) {
        return Object.freeze({
            changed: false,
            outcome: 'manual_reconciliation',
            retryAllowed: false,
        });
    }

    assertDeliveryTransition('leased', 'retry_wait');

    const recordResult = await executeMutation(
        `
        UPDATE communication_dispatch_records
        SET
            status = 'abandoned',
            retry_safe = 0,
            failure_code = 'LEASE_EXPIRED',
            resolved_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND delivery_job_id = ?
          AND status = 'prepared'
          AND lease_version = ?
          AND attempt_number = ?
          AND dispatch_started_at IS NULL
          AND provider_message_id IS NULL
          AND provider_responded_at IS NULL
          AND resolved_at IS NULL
        `,
        [
            dispatch.internal_id,
            job.internal_id,
            job.lease_version,
            attemptCount,
        ],
        connection,
    );

    assertSingleMutation(recordResult);

    const jobResult = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET
            status = 'retry_wait',
            available_at = TIMESTAMPADD(
                SECOND, ?, UTC_TIMESTAMP(6)
            ),
            lease_owner = NULL,
            lease_token = NULL,
            leased_at = NULL,
            lease_expires_at = NULL,
            dispatch_started_at = NULL,
            last_failure_code = 'LEASE_EXPIRED'
        WHERE id = ?
          AND status = 'leased'
          AND lease_version = ?
          AND lease_expires_at <= UTC_TIMESTAMP(6)
          AND dispatch_started_at IS NULL
          AND attempt_count = ?
          AND attempt_count < max_attempts
          AND expires_at > TIMESTAMPADD(
              SECOND, ?, UTC_TIMESTAMP(6)
          )
        `,
        [
            delaySeconds,
            job.internal_id,
            job.lease_version,
            attemptCount,
            delaySeconds,
        ],
        connection,
    );

    assertSingleMutation(jobResult);

    return Object.freeze({
        changed: true,
        outcome: 'retry_scheduled',
        status: 'retry_wait',
        retryAllowed: true,
        delaySeconds,
        attemptCount,
    });
}

export function getRecoveryRepositoryCapabilities() {
    return Object.freeze({
        expiredJobLocking: true,
        expiredDispatchInspection: true,
        uncertainRecoveryStatementsPrepared: true,
        leaseVersionFencing: true,
        automaticResend: false,
        preparedAttemptRecoveryIntegrated: true,
        preparedTerminalRecoveryIntegrated: true,
        runtimeVerified: false,
        recoveryActivationReady: false,
    });
}
