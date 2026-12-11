import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    normalizeDeliveryClaimOptions,
    normalizeDeliveryLeaseIdentity,
    createDeliveryLeaseToken,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

import {
    requireDeliveryTransaction,
    normalizeDeliveryId,
    assertSingleMutation,
} from './delivery.repository.js';

export async function lockClaimableDeliveryJobs(
    input,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const options =
        normalizeDeliveryClaimOptions(input);

    return queryRows(
        `
        SELECT
            CAST(j.id AS CHAR) AS internal_id,
            j.public_id,
            j.channel,
            CAST(j.lease_version AS CHAR) AS lease_version
        FROM communication_delivery_jobs j
        INNER JOIN communication_messages m
            ON m.id = j.message_id
        WHERE j.status IN ('pending', 'retry_wait')
          AND j.available_at <= UTC_TIMESTAMP(6)
          AND j.expires_at > UTC_TIMESTAMP(6)
          AND j.attempt_count < j.max_attempts
          AND j.lease_token IS NULL
          AND m.template_id IS NOT NULL
          AND m.subject IS NULL
          AND m.encrypted_payload LIKE 'v1.%'
          AND m.channel = j.channel
          AND m.status IN ('pending', 'processing')
          AND m.sent_at IS NULL
          AND m.attempt_count = j.attempt_count
          AND m.max_attempts = j.max_attempts
          AND BINARY LEFT(m.recipient, 13) = 'protected:v1:'
          AND m.expires_at > UTC_TIMESTAMP(6)
        ORDER BY
            j.priority ASC,
            j.available_at ASC,
            j.id ASC
        LIMIT ?
        FOR UPDATE SKIP LOCKED
        `,
        [options.batchSize],
        connection,
    );
}

export async function assignDeliveryLease(
    job,
    input,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const options =
        normalizeDeliveryClaimOptions(input);

    const jobId = normalizeDeliveryId(
        job.internal_id,
    );

    const token = createDeliveryLeaseToken();

    const result = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET
            status = 'leased',
            lease_owner = ?,
            lease_token = ?,
            lease_version = lease_version + 1,
            leased_at = UTC_TIMESTAMP(6),
            lease_expires_at = TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            )
        WHERE id = ?
          AND status IN ('pending', 'retry_wait')
          AND lease_token IS NULL
          AND available_at <= UTC_TIMESTAMP(6)
          AND expires_at > UTC_TIMESTAMP(6)
          AND attempt_count < max_attempts
          AND lease_version < 18446744073709551615
        `,
        [
            options.workerId,
            token,
            options.leaseSeconds,
            jobId,
        ],
        connection,
    );

    assertSingleMutation(result);

    const rows = await queryRows(
        `
        SELECT
            public_id,
            CAST(lease_version AS CHAR) AS lease_version
        FROM communication_delivery_jobs
        WHERE id = ?
          AND lease_token = ?
        LIMIT 1
        FOR UPDATE
        `,
        [jobId, token],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Assigned delivery lease unavailable.',
        );
    }

    return normalizeDeliveryLeaseIdentity({
        jobPublicId: rows[0].public_id,
        workerId: options.workerId,
        leaseToken: token,
        leaseVersion: rows[0].lease_version,
    });
}

export async function lockOwnedDeliveryLease(
    input,
    connection,
) {
    requireDeliveryTransaction(connection);

    const identity =
        normalizeDeliveryLeaseIdentity(input);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            CAST(message_id AS CHAR) AS message_id,
            channel,
            status,
            attempt_count,
            max_attempts,
            expires_at,
            lease_expires_at
        FROM communication_delivery_jobs
        WHERE public_id = ?
          AND lease_owner = ?
          AND lease_token = ?
          AND lease_version = ?
          AND status IN ('leased', 'dispatching')
          AND lease_expires_at > UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [
            identity.jobPublicId,
            identity.workerId,
            identity.leaseToken,
            identity.leaseVersion,
        ],
        connection,
    );

    if (rows.length > 1) {
        throw new Error(
            'Unexpected delivery lease cardinality.',
        );
    }

    return rows[0] ?? null;
}

export async function renewOwnedDeliveryLease(
    input,
    leaseSeconds,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const identity =
        normalizeDeliveryLeaseIdentity(input);

    const options =
        normalizeDeliveryClaimOptions({
            workerId: identity.workerId,
            leaseSeconds,
        });

    const result = await executeMutation(
        `
        UPDATE communication_delivery_jobs
        SET lease_expires_at = TIMESTAMPADD(
            SECOND,
            ?,
            UTC_TIMESTAMP(6)
        )
        WHERE public_id = ?
          AND lease_owner = ?
          AND lease_token = ?
          AND lease_version = ?
          AND status IN ('leased', 'dispatching')
          AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            options.leaseSeconds,
            identity.jobPublicId,
            identity.workerId,
            identity.leaseToken,
            identity.leaseVersion,
        ],
        connection,
    );

    return result.affectedRows === 1;
}
