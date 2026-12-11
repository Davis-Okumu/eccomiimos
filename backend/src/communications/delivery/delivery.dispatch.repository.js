import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
    normalizeDeliveryId,
    assertSingleMutation,
} from './delivery.repository.js';

import {
    normalizeDeliveryLeaseIdentity,
    normalizeDeliveryAttemptLimits,
    createDispatchIdempotencyKey,
    assertDispatchFingerprint,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

export async function lockLatestDispatchRecord(
    jobId,
    connection,
) {
    requireDeliveryTransaction(connection);
    normalizeDeliveryId(jobId);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            attempt_number,
            CAST(lease_version AS CHAR) AS lease_version,
            provider,
            provider_account_key,
            idempotency_key,
            request_fingerprint,
            status,
            retry_safe,
            failure_code,
            provider_message_id,
            provider_responded_at,
            resolved_at,
            dispatch_started_at
        FROM communication_dispatch_records
        WHERE delivery_job_id = ?
        ORDER BY attempt_number DESC
        LIMIT 1
        FOR UPDATE
        `,
        [jobId],
        connection,
    );

    if (rows.length > 1) {
        throw new Error(
            'Unexpected dispatch record cardinality.',
        );
    }

    return rows[0] ?? null;
}

export async function insertPreparedDispatchRecord(
    input,
    job,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const identity =
        normalizeDeliveryLeaseIdentity(input.lease);

    const jobId = normalizeDeliveryId(
        job.internal_id,
    );

    if (job.status !== 'leased') {
        throw new Error(
            'A leased job is required.',
        );
    }

    const limits =
        normalizeDeliveryAttemptLimits({
            attemptCount: Number(job.attempt_count),
            maxAttempts: Number(job.max_attempts),
        });

    if (limits.exhausted) {
        throw new Error(
            'Delivery attempts exhausted.',
        );
    }

    const attemptNumber =
        limits.attemptCount + 1;

    const fingerprint =
        assertDispatchFingerprint(
            input.requestFingerprint,
        );

    const idempotencyKey =
        createDispatchIdempotencyKey({
            jobPublicId: identity.jobPublicId,
            attemptNumber,
            provider: input.provider,
            providerAccountKey:
                input.providerAccountKey,
        });

    const previous =
        await lockLatestDispatchRecord(
            jobId,
            connection,
        );

    if (previous) {
        const matchingAttempt =
            Number(previous.attempt_number) ===
                limits.attemptCount;

        const safelyRejected =
            previous.status === 'rejected' &&
            Number(previous.retry_safe) === 1;

        const demonstrablyUndispatched =
            previous.status === 'abandoned' &&
            Number(previous.retry_safe) === 0 &&
            previous.failure_code === 'LEASE_EXPIRED' &&
            previous.dispatch_started_at === null &&
            previous.provider_message_id === null &&
            previous.provider_responded_at === null &&
            previous.resolved_at !== null &&
            BigInt(previous.lease_version) <
                BigInt(identity.leaseVersion);

        if (
            !matchingAttempt ||
            (
                !safelyRejected &&
                !demonstrablyUndispatched
            )
        ) {
            throw new Error(
                'Previous dispatch requires reconciliation.',
            );
        }
    }

    if (
        !previous &&
        limits.attemptCount !== 0
    ) {
        throw new Error(
            'Dispatch history is inconsistent.',
        );
    }

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO communication_dispatch_records (
            public_id,
            delivery_job_id,
            attempt_number,
            lease_version,
            provider,
            provider_account_key,
            idempotency_key,
            request_fingerprint,
            status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'prepared')
        `,
        [
            publicId,
            jobId,
            attemptNumber,
            identity.leaseVersion,
            input.provider,
            input.providerAccountKey,
            idempotencyKey,
            fingerprint,
        ],
        connection,
    );

    assertSingleMutation(result);

    const updated = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET attempt_count = attempt_count + 1
        WHERE id = ?
          AND public_id = ?
          AND status = 'leased'
          AND lease_owner = ?
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
          AND expires_at > UTC_TIMESTAMP(6)
          AND attempt_count = ?
          AND attempt_count < max_attempts
        `,
        [
            jobId,
            identity.jobPublicId,
            identity.workerId,
            identity.leaseToken,
            identity.leaseVersion,
            limits.attemptCount,
        ],
        connection,
    );

    assertSingleMutation(updated);

    const messageId = normalizeDeliveryId(
        job.message_id,
    );

    const synchronized = await executeMutation(
        `
        UPDATE communication_messages
        SET
            status = 'processing',
            attempt_count = ?,
            next_attempt_at = NULL
        WHERE id = ?
          AND channel = ?
          AND status IN ('pending', 'processing')
          AND sent_at IS NULL
          AND attempt_count = ?
          AND max_attempts = ?
          AND template_id IS NOT NULL
          AND subject IS NULL
          AND BINARY LEFT(recipient, 13) = 'protected:v1:'
          AND encrypted_payload LIKE 'v1.%'
          AND expires_at > UTC_TIMESTAMP(6)
        `,
        [
            attemptNumber,
            messageId,
            job.channel,
            limits.attemptCount,
            Number(job.max_attempts),
        ],
        connection,
    );

    assertSingleMutation(synchronized);

    return Object.freeze({
        publicId,
        attemptNumber,
        idempotencyKey,
        status: 'prepared',
        messageStatus: 'processing',
        messageSynchronized: true,
    });
}
