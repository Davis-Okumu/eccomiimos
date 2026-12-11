import {
    assertNormalizedDeliveryProviderOutcome,
} from './delivery.outcome.service.js';

import {
    synchronizeConfirmedDeliveryMessage,
} from './delivery.message-sync.repository.js';

import {
    executeMutation,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
    normalizeDeliveryId,
    assertSingleMutation,
    assertDeliveryPublicId,
} from './delivery.repository.js';

import {
    normalizeDeliveryLeaseIdentity,
    assertDeliveryActivationAllowed,
    assertDeliveryTransition,
} from './delivery.policy.js';

import {
    lockOwnedDeliveryLease,
} from './delivery.lease.repository.js';

import {
    lockLatestDispatchRecord,
} from './delivery.dispatch.repository.js';

export async function markDispatchStarted(
    input,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const lease = normalizeDeliveryLeaseIdentity(
        input.lease,
    );

    const dispatchPublicId = assertDeliveryPublicId(
        input.dispatchPublicId,
    );

    const job = await lockOwnedDeliveryLease(
        lease,
        connection,
    );

    if (!job || job.status !== 'leased') {
        throw new Error('Current delivery lease unavailable.');
    }

    const jobId = normalizeDeliveryId(job.internal_id);

    const dispatch = await lockLatestDispatchRecord(
        jobId,
        connection,
    );

    if (
        !dispatch ||
        dispatch.public_id !== dispatchPublicId ||
        dispatch.status !== 'prepared' ||
        dispatch.lease_version !== lease.leaseVersion ||
        Number(dispatch.attempt_number) !==
            Number(job.attempt_count)
    ) {
        throw new Error('Prepared dispatch record unavailable.');
    }

    assertDeliveryTransition('leased', 'dispatching');

    const recordResult = await executeMutation(
        `
        UPDATE communication_dispatch_records
        SET
            status = 'dispatching',
            dispatch_started_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND delivery_job_id = ?
          AND status = 'prepared'
          AND lease_version = ?
        `,
        [
            dispatch.internal_id,
            jobId,
            lease.leaseVersion,
        ],
        connection,
    );

    assertSingleMutation(recordResult);

    const jobResult = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET
            status = 'dispatching',
            dispatch_started_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND status = 'leased'
          AND lease_owner = ?
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
          AND expires_at > UTC_TIMESTAMP(6)
        `,
        [
            jobId,
            lease.workerId,
            lease.leaseToken,
            lease.leaseVersion,
        ],
        connection,
    );

    assertSingleMutation(jobResult);

    return Object.freeze({
        dispatchPublicId,
        status: 'dispatching',
    });
}

export async function persistDispatchUncertainty(
    input,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const lease = normalizeDeliveryLeaseIdentity(
        input.lease,
    );

    const dispatchPublicId = assertDeliveryPublicId(
        input.dispatchPublicId,
    );

    const job = await lockOwnedDeliveryLease(
        lease,
        connection,
    );

    if (!job || job.status !== 'dispatching') {
        throw new Error('Dispatching delivery lease unavailable.');
    }

    const dispatch = await lockLatestDispatchRecord(
        job.internal_id,
        connection,
    );

    if (
        !dispatch ||
        dispatch.public_id !== dispatchPublicId ||
        dispatch.status !== 'dispatching' ||
        dispatch.lease_version !== lease.leaseVersion ||
        Number(dispatch.attempt_number) !==
            Number(job.attempt_count)
    ) {
        throw new Error('Current dispatch record unavailable.');
    }

    assertDeliveryTransition('dispatching', 'uncertain');

    const recordResult = await executeMutation(
        `
        UPDATE communication_dispatch_records
        SET
            status = 'uncertain',
            retry_safe = 0,
            failure_code = 'PROVIDER_OUTCOME_UNKNOWN'
        WHERE id = ?
          AND delivery_job_id = ?
          AND status = 'dispatching'
          AND lease_version = ?
        `,
        [
            dispatch.internal_id,
            job.internal_id,
            lease.leaseVersion,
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
            last_failure_code = 'PROVIDER_OUTCOME_UNKNOWN'
        WHERE id = ?
          AND status = 'dispatching'
          AND lease_owner = ?
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            job.internal_id,
            lease.workerId,
            lease.leaseToken,
            lease.leaseVersion,
        ],
        connection,
    );

    assertSingleMutation(jobResult);

    return Object.freeze({
        dispatchPublicId,
        status: 'uncertain',
        retryAllowed: false,
    });
}

/**
 * This operation requires authenticated provider-specific
 * result evidence before it can be implemented safely.
 */
export async function persistConfirmedProviderResult(
    input,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    /*
     * Provider authentication must be established by the
     * trusted transport integration before activation.
     *
     * Generic rejected responses must never reach this
     * operation as confirmed outcomes.
     */

    if (!input || typeof input !== 'object') {
        throw new TypeError('Provider result input required.');
    }

    const lease = normalizeDeliveryLeaseIdentity(
        input.lease,
    );

    const dispatchPublicId = assertDeliveryPublicId(
        input.dispatchPublicId,
    );

    const outcome =
        assertNormalizedDeliveryProviderOutcome(
            input.outcome,
        );

    if (
        !outcome ||
        !['accepted', 'delivered'].includes(outcome.status) ||
        outcome.retrySafe !== false ||
        outcome.failureCode !== null ||
        typeof outcome.providerMessageId !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,254}$/.test(
            outcome.providerMessageId,
        )
    ) {
        throw new TypeError(
            'Confirmed provider acceptance or delivery required.',
        );
    }

    const job = await lockOwnedDeliveryLease(
        lease,
        connection,
    );

    if (!job || job.status !== 'dispatching') {
        throw new Error(
            'Current dispatching delivery lease unavailable.',
        );
    }

    const jobId = normalizeDeliveryId(job.internal_id);

    const dispatch = await lockLatestDispatchRecord(
        jobId,
        connection,
    );

    if (
        !dispatch ||
        dispatch.public_id !== dispatchPublicId ||
        dispatch.status !== 'dispatching' ||
        dispatch.lease_version !== lease.leaseVersion ||
        Number(dispatch.attempt_number) !==
            Number(job.attempt_count) ||
        dispatch.dispatch_started_at === null ||
        dispatch.provider_message_id !== null ||
        dispatch.provider_responded_at !== null ||
        dispatch.resolved_at !== null
    ) {
        throw new Error(
            'Current dispatch record cannot accept this outcome.',
        );
    }

    if (
        input.provider !== dispatch.provider ||
        input.providerAccountKey !==
            dispatch.provider_account_key ||
        input.idempotencyKey !== dispatch.idempotency_key
    ) {
        throw new Error(
            'Provider outcome correlation failed.',
        );
    }

    const status = outcome.status;
    const delivered = status === 'delivered';

    assertDeliveryTransition('dispatching', status);

    const recordResult = await executeMutation(
        `
        UPDATE communication_dispatch_records
        SET
            status = ?,
            provider_message_id = ?,
            provider_responded_at = UTC_TIMESTAMP(6),
            resolved_at = CASE
                WHEN ? = 1 THEN UTC_TIMESTAMP(6)
                ELSE NULL
            END,
            retry_safe = 0,
            failure_code = NULL
        WHERE id = ?
          AND delivery_job_id = ?
          AND status = 'dispatching'
          AND lease_version = ?
          AND attempt_number = ?
          AND provider = ?
          AND provider_account_key = ?
          AND idempotency_key = ?
          AND dispatch_started_at IS NOT NULL
          AND provider_message_id IS NULL
          AND provider_responded_at IS NULL
          AND resolved_at IS NULL
        `,
        [
            status,
            outcome.providerMessageId,
            delivered ? 1 : 0,
            dispatch.internal_id,
            jobId,
            lease.leaseVersion,
            Number(job.attempt_count),
            dispatch.provider,
            dispatch.provider_account_key,
            dispatch.idempotency_key,
        ],
        connection,
    );

    assertSingleMutation(recordResult);

    const jobResult = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET
            status = ?,
            accepted_at = COALESCE(
                accepted_at,
                UTC_TIMESTAMP(6)
            ),
            delivered_at = CASE
                WHEN ? = 1 THEN UTC_TIMESTAMP(6)
                ELSE NULL
            END,
            completed_at = CASE
                WHEN ? = 1 THEN UTC_TIMESTAMP(6)
                ELSE NULL
            END,
            lease_owner = NULL,
            lease_token = NULL,
            leased_at = NULL,
            lease_expires_at = NULL,
            last_failure_code = NULL
        WHERE id = ?
          AND status = 'dispatching'
          AND lease_owner = ?
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
          AND attempt_count = ?
        `,
        [
            status,
            delivered ? 1 : 0,
            delivered ? 1 : 0,
            jobId,
            lease.workerId,
            lease.leaseToken,
            lease.leaseVersion,
            Number(job.attempt_count),
        ],
        connection,
    );

    assertSingleMutation(jobResult);

    const message =
        await synchronizeConfirmedDeliveryMessage(
            jobId,
            connection,
        );

    if (message.synchronized !== true) {
        throw new Error(
            'Confirmed delivery message synchronization failed.',
        );
    }

    return Object.freeze({
        dispatchPublicId,
        jobPublicId: lease.jobPublicId,
        status,
        messageStatus: message.status,
        retryAllowed: false,
        messageSynchronizationComplete: true,
        campaignSynchronizationComplete: false,
        deliveryAuthorized: false,
    });
}

export function getDispatchLifecycleCapabilities() {
    return Object.freeze({
        dispatchStartStatementsPrepared: true,
        dispatchLeaseFencing: true,
        transactionalUncertaintyStatementsPrepared: true,
        confirmedResultPersistence: true,
        retryMutationPersistence: false,
        messageStateSynchronization: false,
        confirmedMessageSynchronizationIntegrated: true,
        normalizedOutcomeProvenanceRequired: true,
        runtimeVerified: false,
        deliveryActivationReady: false,
    });
}
