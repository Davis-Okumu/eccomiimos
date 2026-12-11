import {
    findNotificationPreference,
} from './preferences.repository.js';

import {
    persistBusinessNotification,
} from './business-notification.repository.js';

import {
    createBusinessNotificationPublisher,
} from './business-notification.publisher.js';

const publisher = createBusinessNotificationPublisher({
    findPreference: findNotificationPreference,
    persistNotification: persistBusinessNotification,
});

/**
 * Internal business service only.
 *
 * Call after verified state changes, using the same
 * transaction and the recipient from the persisted resource.
 *
 * No email, SMS, payment or other provider calls occur here.
 */
export function publishBusinessNotification(
    notification,
    executor,
) {
    return publisher.publish(notification, executor);
}

export const BUSINESS_NOTIFICATION_CAPABILITIES = Object.freeze({
    internalPublisher: true,
    clientOwnershipRequired: true,
    transactionRequired: true,
    deterministicIdentity: true,
    duplicateReplayProtection: true,
    existingNotificationSchema: true,
    inAppPreferenceEnforcement: true,
    arbitraryContentAccepted: false,
    publicPublishingEndpoint: false,
    emailDelivery: false,
    smsDelivery: false,
    providerRequests: false,
});