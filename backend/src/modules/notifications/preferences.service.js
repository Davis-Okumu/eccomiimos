import {
    NOTIFICATION_TYPE,
    NOTIFICATION_CHANNEL,
} from '../../constants/notification.constants.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    withTransaction,
} from '../../database/transaction.js';

import {
    resolveNotificationOwner,
} from './notification.service.js';

import {
    assertNotificationType,
    assertNotificationChannel,
    assertPreferenceEnabled,
} from './notification.policy.js';

import {
    listNotificationPreferences,
    findNotificationPreference,
    upsertNotificationPreference,
} from './preferences.repository.js';

const MANDATORY_TYPES = new Set([
    NOTIFICATION_TYPE.SECURITY,
]);

const CHANNELS = Object.freeze(
    Object.values(NOTIFICATION_CHANNEL),
);

const TYPES = Object.freeze(
    Object.values(NOTIFICATION_TYPE),
);

function isMandatory(notificationType, channel) {
    return (
        MANDATORY_TYPES.has(notificationType) &&
        channel === NOTIFICATION_CHANNEL.IN_APP
    );
}

function defaultEnabled(notificationType, channel) {
    if (isMandatory(notificationType, channel)) {
        return true;
    }

    return channel === NOTIFICATION_CHANNEL.IN_APP;
}

function projectPreference(notificationType, channel, stored) {
    const mandatory = isMandatory(notificationType, channel);

    return Object.freeze({
        notificationType,
        channel,
        enabled:
            mandatory
                ? true
                : stored?.enabled ??
                    defaultEnabled(notificationType, channel),
        mandatory,
        explicitlyConfigured: stored !== null,
    });
}

export async function listOwnNotificationPreferences({ auth }) {
    const owner = resolveNotificationOwner(auth);
    const stored = await listNotificationPreferences(owner);

    const index = new Map(
        stored.map((item) => [
            `${item.notificationType}:${item.channel}`,
            item,
        ]),
    );

    const preferences = [];

    for (const notificationType of TYPES) {
        for (const channel of CHANNELS) {
            const existing =
                index.get(`${notificationType}:${channel}`) ?? null;

            preferences.push(
                projectPreference(
                    notificationType,
                    channel,
                    existing,
                ),
            );
        }
    }

    return Object.freeze({
        preferences: Object.freeze(preferences),
    });
}

export async function updateOwnNotificationPreference({
    auth,
    notificationType,
    channel,
    enabled,
}) {
    const owner = resolveNotificationOwner(auth);

    const type = assertNotificationType(notificationType);
    const normalizedChannel = assertNotificationChannel(channel);
    const normalizedEnabled = assertPreferenceEnabled(enabled);

    if (
        isMandatory(type, normalizedChannel) &&
        !normalizedEnabled
    ) {
        throw new AuthorizationError();
    }

    return withTransaction(async (connection) => {
        const stored = await upsertNotificationPreference(
            {
                owner,
                notificationType: type,
                channel: normalizedChannel,
                enabled: normalizedEnabled,
            },
            connection,
        );

        return projectPreference(
            type,
            normalizedChannel,
            stored,
        );
    });
}

export async function resolveOwnNotificationPreference({
    auth,
    notificationType,
    channel,
}) {
    const owner = resolveNotificationOwner(auth);

    const type = assertNotificationType(notificationType);
    const normalizedChannel = assertNotificationChannel(channel);

    const stored = await findNotificationPreference({
        owner,
        notificationType: type,
        channel: normalizedChannel,
    });

    return projectPreference(
        type,
        normalizedChannel,
        stored,
    );
}
