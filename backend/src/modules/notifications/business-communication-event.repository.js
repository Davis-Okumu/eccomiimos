import {
    buildBusinessNotification,
    requireNotificationTransaction,
} from './business-notification.policy.js';

import {
    resolveBusinessCommunicationCandidates,
} from './business-communication.mapping.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const BUSINESS_COMMUNICATION_EVENT_POLICY =
    Object.freeze({
        evidenceVersion: 1,
        maximumEventAgeHours: 72,
        externalDeliveryAuthorized: false,
        queueMutationAuthorized: false,
    });

function projectEvent(row) {
    const expected = buildBusinessNotification({
        clientId: row.clientId,
        eventName: row.eventName,
        subjectPublicId: row.subjectPublicId,
        occurrence: row.occurrence,
    });

    if (
        row.publicId !== expected.publicId ||
        row.eventKey !== expected.eventKey ||
        String(row.clientId) !== expected.owner.actorId
    ) {
        throw new Error(
            'Business communication event identity conflict.',
        );
    }

    const candidates =
        resolveBusinessCommunicationCandidates(
            expected.eventName,
        );

    if (candidates.length === 0) {
        throw new Error(
            'Persisted communication event is not authorized.',
        );
    }

    return Object.freeze({
        publicId: expected.publicId,
        clientId: expected.owner.actorId,
        eventName: expected.eventName,
        subjectPublicId: expected.subjectPublicId,
        occurrence: expected.occurrence,
        candidates,
        deliveryAuthorized: false,
        queueAllowed: false,
    });
}

async function findEvent(
    publicId,
    connection,
    { freshOnly = false, lock = false } = {},
) {
    requireNotificationTransaction(connection);

    if (
        typeof publicId !== 'string' ||
        !UUID_PATTERN.test(publicId)
    ) {
        throw new TypeError(
            'Invalid communication event identifier.',
        );
    }

    const [rows] = await connection.execute(
        `
        SELECT
            public_id AS publicId,
            CAST(client_id AS CHAR) AS clientId,
            event_name AS eventName,
            subject_public_id AS subjectPublicId,
            occurrence,
            event_key AS eventKey
        FROM business_communication_events
        WHERE public_id = ?
        ${
            freshOnly
                ? 'AND expires_at > UTC_TIMESTAMP(6)'
                : ''
        }
        LIMIT 1
        ${lock ? 'FOR UPDATE' : ''}
        `,
        [publicId],
    );

    if (!Array.isArray(rows) || rows.length > 1) {
        throw new Error(
            'Unexpected communication evidence result.',
        );
    }

    return rows[0]
        ? projectEvent(rows[0])
        : null;
}

/**
 * Record a trusted business event in the original
 * business transaction.
 *
 * This operation is independent of in-app preferences.
 * External channel preferences are checked later.
 *
 * Duplicate publication cannot change the event identity
 * or extend its expiry window.
 */
export async function persistBusinessCommunicationEvent(
    input,
    connection,
) {
    requireNotificationTransaction(connection);

    const event = buildBusinessNotification(input);

    const candidates =
        resolveBusinessCommunicationCandidates(
            event.eventName,
        );

    if (candidates.length === 0) {
        return Object.freeze({
            status: 'excluded',
            publicId: null,
            deliveryAuthorized: false,
        });
    }

    await connection.execute(
        `
        INSERT INTO business_communication_events (
            public_id,
            client_id,
            event_name,
            subject_public_id,
            occurrence,
            event_key,
            created_at,
            expires_at
        )
        VALUES (
            ?,
            CAST(? AS UNSIGNED),
            ?,
            ?,
            ?,
            ?,
            UTC_TIMESTAMP(6),
            DATE_ADD(
                UTC_TIMESTAMP(6),
                INTERVAL 72 HOUR
            )
        )
        ON DUPLICATE KEY UPDATE
            public_id = public_id
        `,
        [
            event.publicId,
            event.owner.actorId,
            event.eventName,
            event.subjectPublicId,
            event.occurrence,
            event.eventKey,
        ],
    );

    const persisted = await findEvent(
        event.publicId,
        connection,
        { lock: true },
    );

    if (
        !persisted ||
        persisted.publicId !== event.publicId ||
        persisted.clientId !== event.owner.actorId ||
        persisted.eventName !== event.eventName ||
        persisted.subjectPublicId !== event.subjectPublicId ||
        persisted.occurrence !== event.occurrence
    ) {
        throw new Error(
            'Durable communication publication failed.',
        );
    }

    return Object.freeze({
        status: 'recorded',
        publicId: event.publicId,
        deliveryAuthorized: false,
    });
}

/**
 * Only unexpired, internally published events are
 * candidates for further eligibility inspection.
 */
export function findFreshBusinessCommunicationEvent(
    publicId,
    connection,
) {
    return findEvent(publicId, connection, {
        freshOnly: true,
    });
}