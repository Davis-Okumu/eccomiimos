import {
    AuthenticationError,
    AuthorizationError,
    NotFoundError,
} from '../../errors/index.js';

import {
    normalizeNotificationOwner,
} from './notification.policy.js';

import {
    listNotificationRows,
    findNotificationRow,
    countUnreadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
} from './notification.repository.js';

export function resolveNotificationOwner(auth) {
    if (!auth?.actorId) {
        throw new AuthenticationError();
    }

    if (
        !['admin', 'client'].includes(auth.actorType) ||
        auth.mustChangePassword !== false ||
        (
            auth.mfaRequired === true &&
            auth.mfaVerified !== true
        )
    ) {
        throw new AuthorizationError();
    }

    return normalizeNotificationOwner({
        actorType: auth.actorType,
        actorId: auth.actorId,
    });
}

function projectNotification(row) {
    return Object.freeze({
        publicId: row.publicId,
        notificationType: row.notificationType,
        title: row.title,
        body: row.body,
        targetPath: row.targetPath,
        readAt: row.readAt,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
    });
}

export async function listOwnNotifications({
    auth,
    limit = 25,
    beforePublicId = null,
    unreadOnly = false,
    notificationType = null,
}) {
    const owner = resolveNotificationOwner(auth);

    let beforeId = null;

    if (beforePublicId !== null) {
        const cursor = await findNotificationRow(
            owner,
            beforePublicId,
        );

        if (!cursor) {
            throw new NotFoundError();
        }

        beforeId = cursor.internalId;
    }

    const result = await listNotificationRows({
        owner,
        limit,
        beforeId,
        unreadOnly,
        notificationType,
    });

    const items = result.items.map(projectNotification);

    return Object.freeze({
        items: Object.freeze(items),
        pagination: Object.freeze({
            limit,
            hasMore: result.hasMore,
            nextCursor:
                result.hasMore && items.length > 0
                    ? items[items.length - 1].publicId
                    : null,
        }),
    });
}

export async function getOwnNotification({ auth, publicId }) {
    const owner = resolveNotificationOwner(auth);
    const row = await findNotificationRow(owner, publicId);

    if (!row) {
        throw new NotFoundError();
    }

    return projectNotification(row);
}

export async function getOwnUnreadNotificationCount({ auth }) {
    const owner = resolveNotificationOwner(auth);

    return Object.freeze({
        unreadCount: await countUnreadNotifications(owner),
    });
}

export async function readOwnNotification({ auth, publicId }) {
    const owner = resolveNotificationOwner(auth);

    await markNotificationRead(owner, publicId);

    const row = await findNotificationRow(owner, publicId);

    if (!row) {
        throw new NotFoundError();
    }

    return projectNotification(row);
}

export async function readAllOwnNotifications({ auth }) {
    const owner = resolveNotificationOwner(auth);

    return Object.freeze({
        updatedCount: await markAllNotificationsRead(owner),
    });
}

export async function dismissOwnNotification({ auth, publicId }) {
    const owner = resolveNotificationOwner(auth);

    await dismissNotification(owner, publicId);

    // Deliberately avoid revealing whether an identifier belongs
    // to another account or whether it was already dismissed.
    return Object.freeze({
        acknowledged: true,
    });
}
