import {
    buildBusinessNotification,
    requireNotificationTransaction,
} from './business-notification.policy.js';

export function createBusinessNotificationPublisher({
    findPreference,
    persistNotification,
}) {
    if (
        typeof findPreference !== 'function' ||
        typeof persistNotification !== 'function'
    ) {
        throw new TypeError(
            'Complete notification publisher dependencies are required.',
        );
    }

    async function publish(input, executor) {
        requireNotificationTransaction(executor);

        const notification = buildBusinessNotification(input);

        // Normal business notifications respect the owner's own
        // in-app preferences. Default is enabled if never configured.
        const preference = await findPreference({
            owner: notification.owner,
            notificationType: notification.notificationType,
            channel: 'in_app',
        }, executor);

        if (
            preference !== null &&
            (
                !preference ||
                typeof preference.enabled !== 'boolean' ||
                preference.notificationType !== notification.notificationType ||
                preference.channel !== 'in_app'
            )
        ) {
            throw new Error('Invalid stored notification preference.');
        }

        if (preference?.enabled === false) {
            return Object.freeze({
                status: 'suppressed',
                publicId: null,
            });
        }

        const persisted = await persistNotification(
            notification,
            executor,
        );

        if (
            !persisted ||
            persisted.publicId !== notification.publicId ||
            persisted.status !== 'available'
        ) {
            throw new Error('Notification persistence did not complete.');
        }

        return Object.freeze({
            status: 'available',
            publicId: notification.publicId,
        });
    }

    return Object.freeze({ publish });
}