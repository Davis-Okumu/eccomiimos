import {
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    buildBusinessNotification,
    requireNotificationTransaction,
} from './business-notification.policy.js';

export async function persistBusinessNotification(
    notification,
    executor,
) {
    requireNotificationTransaction(executor);

    // Reconstruct the notification from the controlled registry.
    // Never accept arbitrary message content from an HTTP client.
    const expected = buildBusinessNotification({
        eventName: notification.eventName,
        clientId: notification.owner.actorId,
        subjectPublicId: notification.subjectPublicId,
        occurrence: notification.occurrence,
    });

    if (
        notification.owner.actorType !== 'client' ||
        notification.publicId !== expected.publicId ||
        notification.eventKey !== expected.eventKey
    ) {
        throw new Error('Invalid business notification identity.');
    }

    const metadata = JSON.stringify({
        version: 1,
        notificationEventKey: expected.eventKey,
        eventName: expected.eventName,
        subjectPublicId: expected.subjectPublicId,
    });

    // The existing unique public_id constraint makes retries safe.
    // Duplicate processing never resets read/dismissed state.
    await executeMutation(
        `INSERT INTO notifications (
            public_id,
            administrator_id,
            client_id,
            notification_type,
            title,
            body,
            target_path,
            metadata_json
        ) VALUES (?, NULL, CAST(? AS UNSIGNED), ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            public_id = public_id`,
        [
            expected.publicId,
            expected.owner.actorId,
            expected.notificationType,
            expected.title,
            expected.body,
            expected.targetPath,
            metadata,
        ],
        executor,
    );

    const row = await queryOne(
        `SELECT
            public_id AS publicId,
            administrator_id AS administratorId,
            CAST(client_id AS CHAR) AS clientId,
            notification_type AS notificationType,
            JSON_UNQUOTE(
                JSON_EXTRACT(
                    metadata_json,
                    '$.notificationEventKey'
                )
            ) AS eventKey
         FROM notifications
         WHERE public_id = ?
         FOR UPDATE`,
        [expected.publicId],
        executor,
    );

    // A conflicting identity must not be mistaken for
    // successful notification persistence.
    if (
        !row ||
        row.publicId !== expected.publicId ||
        row.administratorId !== null ||
        row.clientId !== expected.owner.actorId ||
        row.notificationType !== expected.notificationType ||
        row.eventKey !== expected.eventKey
    ) {
        throw new Error('Business notification identity conflict.');
    }

    return Object.freeze({
        status: 'available',
        publicId: expected.publicId,
    });
}