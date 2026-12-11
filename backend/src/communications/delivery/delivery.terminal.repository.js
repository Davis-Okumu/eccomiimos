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

import {
    synchronizeTerminalDeliveryMessage,
} from './delivery.message-sync.repository.js';

const TERMINAL_ACTIVATION = Object.freeze({
    enabled: false,
    campaignSynchronizationIntegrated: false,
    runtimeVerified: false,
});

function assertTerminalActivationAllowed() {
    assertDeliveryActivationAllowed();

    if (!TERMINAL_ACTIVATION.enabled) {
        throw new Error(
            'Terminal delivery persistence is disabled.',
        );
    }
}

function unchanged(outcome) {
    return Object.freeze({
        changed: false,
        outcome,
        retryAllowed: false,
        deliveryAuthorized: false,
    });
}

/**
 * Terminate an expired prepared attempt only where
 * the authoritative records establish that provider
 * dispatch never started.
 */
export async function persistUndispatchedTerminalOutcome(
    jobPublicId,
    connection,
) {
    assertTerminalActivationAllowed();
    requireDeliveryTransaction(connection);
    assertDeliveryPublicId(jobPublicId);

    const jobs = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            status,
            attempt_count,
            max_attempts,
            dispatch_started_at,
            expires_at <= UTC_TIMESTAMP(6)
                AS is_expired,
            CAST(lease_version AS CHAR)
                AS lease_version
        FROM communication_delivery_jobs
        WHERE public_id = ?
          AND status = 'leased'
          AND lease_expires_at <= UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [jobPublicId],
        connection,
    );

    if (jobs.length === 0) {
        return unchanged('skipped');
    }

    if (jobs.length !== 1) {
        throw new Error(
            'Unexpected terminal job cardinality.',
        );
    }

    const job = jobs[0];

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
            'Invalid terminal delivery attempt limits.',
        );
    }

    const dispatch = await lockLatestDispatchRecord(
        job.internal_id,
        connection,
    );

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
        return unchanged('manual_reconciliation');
    }

    const expired = Number(job.is_expired) === 1;

    const exhausted = attemptCount >= maxAttempts;

    if (!expired && !exhausted) {
        return unchanged('manual_reconciliation');
    }

    const status = expired ? 'expired' : 'failed';

    assertDeliveryTransition('leased', status);

    /*
     * Retain the established LEASE_EXPIRED failure
     * classification and preserve attempt history.
     */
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
            status = ?,
            completed_at = UTC_TIMESTAMP(6),
            lease_owner = NULL,
            lease_token = NULL,
            leased_at = NULL,
            lease_expires_at = NULL,
            last_failure_code = 'LEASE_EXPIRED'
        WHERE id = ?
          AND status = 'leased'
          AND lease_version = ?
          AND lease_expires_at <= UTC_TIMESTAMP(6)
          AND dispatch_started_at IS NULL
          AND attempt_count = ?
          AND max_attempts = ?
          AND (
              (
                  ? = 'expired'
                  AND expires_at <= UTC_TIMESTAMP(6)
              )
              OR
              (
                  ? = 'failed'
                  AND attempt_count >= max_attempts
                  AND expires_at > UTC_TIMESTAMP(6)
              )
          )
        `,
        [
            status,
            job.internal_id,
            job.lease_version,
            attemptCount,
            maxAttempts,
            status,
            status,
        ],
        connection,
    );

    assertSingleMutation(jobResult);

    const message =
        await synchronizeTerminalDeliveryMessage(
            job.internal_id,
            connection,
        );

    if (
        message.synchronized !== true ||
        message.status !== status
    ) {
        throw new Error(
            'Terminal message synchronization failed.',
        );
    }

    return Object.freeze({
        changed: true,
        outcome: 'prepared_terminal',
        status,
        attemptCount,
        retryAllowed: false,
        messageSynchronizationComplete: true,
        campaignSynchronizationComplete: false,
        deliveryAuthorized: false,
    });
}

export function getTerminalDeliveryCapabilities() {
    return Object.freeze({
        authoritativeJobLocking: true,
        authoritativeDispatchLocking: true,
        undispatchedAttemptValidation: true,
        expiredLeaseFencing: true,
        databaseClockExpiryValidation: true,
        attemptExhaustionPersistence: true,
        expiredDeliveryPersistence: true,
        terminalMessageSynchronization: true,
        dispatchHistoryPreservation: true,
        attemptHistoryPreservation: true,
        uncertainOutcomeMutationProhibited: true,
        automaticResendAuthorized: false,
        campaignSynchronizationIntegrated: false,
        activeCancellationIntegrated: false,
        unstartedClaimReleaseIntegrated: false,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });
}
