import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    normalizeNotificationOwner,
    getNotificationOwnerColumn,
    assertNotificationPublicId,
    assertNotificationType,
    assertNotificationChannel,
    assertPreferenceEnabled,
} from './notification.policy.js';

function mapPreference(row) {
    if (!row) {
        return null;
    }

    if (![0, 1].includes(row.is_enabled)) {
        throw new Error('Invalid stored notification preference.');
    }

    return Object.freeze({
        publicId: assertNotificationPublicId(row.public_id),
        notificationType: assertNotificationType(row.notification_type),
        channel: assertNotificationChannel(row.channel),
        enabled: row.is_enabled === 1,
    });
}

export async function listNotificationPreferences(owner, executor) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const rows = await queryRows(
        `
        SELECT
            public_id,
            notification_type,
            channel,
            is_enabled
        FROM notification_preferences
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
        ORDER BY notification_type ASC, channel ASC
        `,
        [identity.actorId],
        executor,
    );

    return Object.freeze(rows.map(mapPreference));
}

export async function findNotificationPreference(
    {
        owner,
        notificationType,
        channel,
    },
    executor,
) {
    const identity = normalizeNotificationOwner(owner);
    const ownerColumn = getNotificationOwnerColumn(identity.actorType);

    const row = await queryOne(
        `
        SELECT
            public_id,
            notification_type,
            channel,
            is_enabled
        FROM notification_preferences
        WHERE ${ownerColumn} = CAST(? AS UNSIGNED)
          AND BINARY notification_type = ?
          AND BINARY channel = ?
        `,
        [
            identity.actorId,
            assertNotificationType(notificationType),
            assertNotificationChannel(channel),
        ],
        executor,
    );

    return mapPreference(row);
}

export async function upsertNotificationPreference(
    {
        owner,
        notificationType,
        channel,
        enabled,
    },
    executor,
) {
    const identity = normalizeNotificationOwner(owner);

    const administratorId =
        identity.actorType === 'admin' ? identity.actorId : null;

    const clientId =
        identity.actorType === 'client' ? identity.actorId : null;

    const type = assertNotificationType(notificationType);
    const normalizedChannel = assertNotificationChannel(channel);
    const enabledValue = assertPreferenceEnabled(enabled) ? 1 : 0;

    await executeMutation(
        `
        INSERT INTO notification_preferences (
            public_id,
            administrator_id,
            client_id,
            notification_type,
            channel,
            is_enabled
        )
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            is_enabled = ?
        `,
        [
            randomUUID(),
            administratorId,
            clientId,
            type,
            normalizedChannel,
            enabledValue,
            enabledValue,
        ],
        executor,
    );

    const preference = await findNotificationPreference(
        {
            owner: identity,
            notificationType: type,
            channel: normalizedChannel,
        },
        executor,
    );

    if (!preference) {
        throw new Error('Notification preference could not be resolved.');
    }

    return preference;
}
