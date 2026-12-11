import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    NOTIFICATION_LIMITS,
    normalizeNotificationOwner,
    getNotificationOwnerColumn,
    normalizeNotificationDatabaseId,
    assertNotificationPublicId,
    assertNotificationType,
    normalizeNotificationLimit,
    normalizeNotificationText,
    normalizeNotificationTargetPath,
    normalizeNotificationExpiry,
} from './notification.policy.js';

const SELECT_FIELDS = `
    CAST(id AS CHAR) AS internal_id,
    public_id,
    notification_type,
    title,
    body,
    target_path,
    DATE_FORMAT(read_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS read_at,
    DATE_FORMAT(dismissed_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS dismissed_at,
    DATE_FORMAT(expires_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS expires_at,
    DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS created_at
`;

const VISIBLE_CONDITION = `
    dismissed_at IS NULL
    AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP(6))
`;

function mapRow(row) {
    if (!row) {
        return null;
    }

    return Object.freeze({
        internalId: normalizeNotificationDatabaseId(row.internal_id),
        publicId: assertNotificationPublicId(row.public_id),
        notificationType: assertNotificationType(row.notification_type),
        title: row.title,
        body: row.body,
        targetPath: normalizeNotificationTargetPath(row.target_path),
        readAt: row.read_at,
        dismissedAt: row.dismissed_at,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
    });
}

export async function insertNotification(
    {
        owner,
        publicId = randomUUID(),
        notificationType,
        title,
        body,
        targetPath = null,
        expiresAt = null,
    },
    executor,
) {
    const identity = normalizeNotificationOwner(owner);

    const administratorId =
        identity.actorType === 'admin' ? identity.actorId : null;

    const clientId =
        identity.actorType === 'client' ? identity.actorId : null;

    const id = assertNotificationPublicId(publicId);

    await executeMutation(
        `
        INSERT INTO notifications (
            public_id,
            administrator_id,
            client_id,
            notification_type,
            title,
            body,
            target_path,
            expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
            id,
            administratorId,
            clientId,
            assertNotificationType(notificationType),
            normalizeNotificationText(
                title,
                NOTIFICATION_LIMITS.titleLength,
            ),
            normalizeNotificationText(
                body,
                NOTIFICATION_LIMITS.bodyLength,
            ),
            normalizeNotificationTargetPath(targetPath),
            normalizeNotificationExpiry(expiresAt),
        ],
        executor,
    );

    return id;
}

export async function listNotificationRows(
    {
        owner,
        limit = NOTIFICATION_LIMITS.defaultPageSize,
        beforeId = null,
        unreadOnly = false,
        notificationType = null,
    },
    executor,
) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);
    const pageSize = normalizeNotificationLimit(limit);

    if (typeof unreadOnly !== 'boolean') {
        throw new TypeError('Invalid unread filter.');
    }

    const conditions = [
        `${ownerColumn} = CAST(? AS UNSIGNED)`,
        VISIBLE_CONDITION,
    ];

    const parameters = [identity.actorId];

    if (unreadOnly) {
        conditions.push('read_at IS NULL');
    }

    if (notificationType !== null) {
        conditions.push('BINARY notification_type = ?');
        parameters.push(assertNotificationType(notificationType));
    }

    if (beforeId !== null) {
        conditions.push('id < CAST(? AS UNSIGNED)');
        parameters.push(normalizeNotificationDatabaseId(beforeId));
    }

    parameters.push(pageSize + 1);

    const rows = await queryRows(
        `
        SELECT ${SELECT_FIELDS}
        FROM notifications
        WHERE ${conditions.join(' AND ')}
        ORDER BY id DESC
        LIMIT ?
        `,
        parameters,
        executor,
    );

    const hasMore = rows.length > pageSize;
    const items = rows.slice(0, pageSize).map(mapRow);

    return Object.freeze({
        items: Object.freeze(items),
        hasMore,
        nextInternalId:
            hasMore && items.length > 0
                ? items[items.length - 1].internalId
                : null,
    });
}

export async function findNotificationRow(
    owner,
    publicId,
    executor,
) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const row = await queryOne(
        `
        SELECT ${SELECT_FIELDS}
        FROM notifications
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
          AND public_id = ?
          AND ${VISIBLE_CONDITION}
        `,
        [
            identity.actorId,
            assertNotificationPublicId(publicId),
        ],
        executor,
    );

    return mapRow(row);
}

export async function countUnreadNotifications(owner, executor) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const row = await queryOne(
        `
        SELECT CAST(COUNT(*) AS CHAR) AS unread_count
        FROM notifications
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
          AND read_at IS NULL
          AND ${VISIBLE_CONDITION}
        `,
        [identity.actorId],
        executor,
    );

    if (!row || !/^[0-9]+$/.test(row.unread_count)) {
        throw new Error('Invalid notification count result.');
    }

    return row.unread_count;
}

export async function markNotificationRead(
    owner,
    publicId,
    executor,
) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const result = await executeMutation(
        `
        UPDATE notifications
        SET read_at = UTC_TIMESTAMP(6)
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
          AND public_id = ?
          AND read_at IS NULL
          AND ${VISIBLE_CONDITION}
        `,
        [
            identity.actorId,
            assertNotificationPublicId(publicId),
        ],
        executor,
    );

    return result.affectedRows === 1;
}

export async function markAllNotificationsRead(owner, executor) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const result = await executeMutation(
        `
        UPDATE notifications
        SET read_at = UTC_TIMESTAMP(6)
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
          AND read_at IS NULL
          AND ${VISIBLE_CONDITION}
        `,
        [identity.actorId],
        executor,
    );

    return result.affectedRows;
}

export async function dismissNotification(
    owner,
    publicId,
    executor,
) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const result = await executeMutation(
        `
        UPDATE notifications
        SET dismissed_at = UTC_TIMESTAMP(6)
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
          AND public_id = ?
          AND ${VISIBLE_CONDITION}
        `,
        [
            identity.actorId,
            assertNotificationPublicId(publicId),
        ],
        executor,
    );

    return result.affectedRows === 1;
}
