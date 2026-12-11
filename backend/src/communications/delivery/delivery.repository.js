import {
    assertGeneralMessageType,
} from '../messages/message.policy.js';

import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    assertDeliveryChannel,
    normalizeDeliveryAttemptLimits,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

export function requireDeliveryTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A delivery transaction is required.',
        );
    }

    return connection;
}

export function normalizeDeliveryId(value) {
    if (
        typeof value !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(value) ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid delivery database identifier.',
        );
    }

    return value;
}

export function assertDeliveryPublicId(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
    ) {
        throw new TypeError(
            'Invalid delivery public identifier.',
        );
    }

    return value;
}

export function assertSingleMutation(result) {
    if (!result || result.affectedRows !== 1) {
        throw new Error(
            'Expected exactly one delivery mutation.',
        );
    }

    return result;
}

export async function lockDeliveryJob(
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
            CAST(message_id AS CHAR) AS message_id,
            channel,
            status,
            priority,
            attempt_count,
            max_attempts,
            available_at,
            expires_at,
            lease_owner,
            lease_token,
            CAST(lease_version AS CHAR) AS lease_version,
            lease_expires_at,
            dispatch_started_at
        FROM communication_delivery_jobs
        WHERE public_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [jobPublicId],
        connection,
    );

    if (rows.length > 1) {
        throw new Error(
            'Unexpected delivery job cardinality.',
        );
    }

    return rows[0] ?? null;
}

export async function lockProtectedQueueMessage(
    messagePublicId,
    connection,
) {
    requireDeliveryTransaction(connection);
    assertDeliveryPublicId(messagePublicId);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            channel,
            message_type,
            status,
            priority,
            max_attempts,
            scheduled_at,
            expires_at
        FROM communication_messages
        WHERE public_id = ?
          AND template_id IS NOT NULL
          AND subject IS NULL
          AND encrypted_payload LIKE 'v1.%'
          AND channel IN ('email', 'sms')
          AND status = 'draft'
          AND attempt_count = 0
          AND sent_at IS NULL
          AND BINARY LEFT(recipient, 13) = 'protected:v1:'
          AND expires_at > UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [messagePublicId],
        connection,
    );

    if (rows.length > 1) {
        throw new Error(
            'Unexpected protected message cardinality.',
        );
    }

    return rows[0] ?? null;
}

export async function findDeliveryJobForMessage(
    messageId,
    connection,
) {
    requireDeliveryTransaction(connection);
    normalizeDeliveryId(messageId);

    const rows = await queryRows(
        `
        SELECT public_id, status
        FROM communication_delivery_jobs
        WHERE message_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [messageId],
        connection,
    );

    if (rows.length > 1) {
        throw new Error(
            'Duplicate delivery job association.',
        );
    }

    return rows[0] ?? null;
}

/**
 * Internal persistence preparation only.
 * The activation guard deliberately prevents execution.
 */
export async function insertProtectedDeliveryJob(
    message,
    connection,
) {
    assertDeliveryActivationAllowed();

    requireDeliveryTransaction(connection);

    const messageId = normalizeDeliveryId(
        message.internal_id,
    );

    const channel = assertDeliveryChannel(
        message.channel,
    );

    const limits = normalizeDeliveryAttemptLimits({
        attemptCount: 0,
        maxAttempts: Number(message.max_attempts),
    });

    assertGeneralMessageType(message.message_type);

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO communication_delivery_jobs (
            public_id,
            message_id,
            channel,
            status,
            priority,
            attempt_count,
            max_attempts,
            available_at,
            expires_at
        )
        SELECT
            ?,
            id,
            ?,
            'pending',
            priority,
            0,
            ?,
            GREATEST(
                COALESCE(scheduled_at, UTC_TIMESTAMP(6)),
                UTC_TIMESTAMP(6)
            ),
            expires_at
        FROM communication_messages
        WHERE id = ?
          AND status = 'draft'
          AND attempt_count = 0
          AND sent_at IS NULL
          AND BINARY LEFT(recipient, 13) = 'protected:v1:'
          AND template_id IS NOT NULL
          AND subject IS NULL
          AND encrypted_payload LIKE 'v1.%'
          AND expires_at > UTC_TIMESTAMP(6)
        `,
        [
            publicId,
            channel,
            limits.maxAttempts,
            messageId,
        ],
        connection,
    );

    assertSingleMutation(result);

    const synchronized = await executeMutation(
        `
        UPDATE communication_messages
        SET
            status = 'pending',
            next_attempt_at = GREATEST(
                COALESCE(scheduled_at, UTC_TIMESTAMP(6)),
                UTC_TIMESTAMP(6)
            )
        WHERE id = ?
          AND public_id = ?
          AND channel = ?
          AND status = 'draft'
          AND attempt_count = 0
          AND max_attempts = ?
          AND sent_at IS NULL
          AND template_id IS NOT NULL
          AND subject IS NULL
          AND BINARY LEFT(recipient, 13) = 'protected:v1:'
          AND encrypted_payload LIKE 'v1.%'
          AND expires_at > UTC_TIMESTAMP(6)
        `,
        [
            messageId,
            message.public_id,
            channel,
            Number(message.max_attempts),
        ],
        connection,
    );

    assertSingleMutation(synchronized);

    return Object.freeze({
        publicId,
        status: 'pending',
        messageStatus: 'pending',
        messageSynchronized: true,
    });
}

export function getDeliveryRepositoryCapabilities() {
    return Object.freeze({
        protectedMessageLookup: true,
        transactionalJobLookup: true,
        queueInsertStatementPrepared: true,
        transactionalQueueMessageSyncPrepared: true,
        queueActivationReady: false,
        runtimeVerified: false,
    });
}
