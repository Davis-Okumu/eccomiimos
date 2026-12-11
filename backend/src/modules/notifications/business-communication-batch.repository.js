import {
    requireNotificationTransaction,
} from './business-notification.policy.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const BUSINESS_COMMUNICATION_BATCH_LIMITS =
    Object.freeze({
        defaultBatchSize: 10,
        maximumBatchSize: 25,
        channels: Object.freeze(['email', 'sms']),
    });

export function assertCommunicationBatchId(value) {
    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid communication batch identifier.',
        );
    }

    return value;
}

export function normalizeCommunicationBatchOptions({
    limit = BUSINESS_COMMUNICATION_BATCH_LIMITS.defaultBatchSize,
    cursor = null,
} = {}) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > BUSINESS_COMMUNICATION_BATCH_LIMITS.maximumBatchSize
    ) {
        throw new TypeError(
            'Invalid communication batch size.',
        );
    }

    if (cursor !== null) {
        assertCommunicationBatchId(cursor);
    }

    return Object.freeze({
        limit,
        cursor,
    });
}

/**
 * Keyset pagination over unexpired durable events.
 *
 * No message data or recipient information is returned.
 * Reaching the end permits a new sweep from the beginning.
 */
export async function listFreshBusinessCommunicationIds(
    options,
    connection,
) {
    requireNotificationTransaction(connection);

    const {
        limit,
        cursor,
    } = normalizeCommunicationBatchOptions(options);

    const [rows] = await connection.execute(
        `
        SELECT public_id AS publicId
        FROM business_communication_events
        WHERE expires_at > UTC_TIMESTAMP(6)
          ${cursor === null ? '' : 'AND public_id > ?'}
        ORDER BY public_id ASC
        LIMIT ?
        `,
        cursor === null
            ? [limit]
            : [cursor, limit],
    );

    if (
        !Array.isArray(rows) ||
        rows.length > limit
    ) {
        throw new Error(
            'Invalid communication event scan result.',
        );
    }

    let previous = cursor;

    const ids = rows.map(row => {
        const value =
            assertCommunicationBatchId(row.publicId);

        if (
            previous !== null &&
            value <= previous
        ) {
            throw new Error(
                'Invalid communication cursor ordering.',
            );
        }

        previous = value;

        return value;
    });

    return Object.freeze(ids);
}