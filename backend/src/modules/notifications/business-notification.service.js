import {
    findNotificationPreference,
} from './preferences.repository.js';

import {
    persistBusinessNotification,
} from './business-notification.repository.js';

import {
    createBusinessNotificationPublisher,
} from './business-notification.publisher.js';

import {
    persistBusinessCommunicationEvent,
} from './business-communication-event.repository.js';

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
export async function publishBusinessNotification(
    notification,
    executor,
) {
    // Both records use the same originating transaction.
    //
    // External event evidence must not depend on whether
    // the customer has disabled in-app notifications.
    await persistBusinessCommunicationEvent(
        notification,
        executor,
    );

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
    durableCommunicationEventPublication: true,
    externalEventEvidenceIndependentOfInAppPreference: true,
    externalDeliveryAuthorized: false,
    arbitraryContentAccepted: false,
    publicPublishingEndpoint: false,
    emailDelivery: false,
    smsDelivery: false,
    providerRequests: false,
});