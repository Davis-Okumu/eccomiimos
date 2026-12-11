import {
    WEBHOOK_EVENT_TYPE,
} from './webhook.constants.js';

import {
    assertWebhookEventType,
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

export function classifyWebhookSuppression({
    eventType,
    channel,
}) {
    assertWebhookEventType(eventType);

    if (!['email', 'sms'].includes(channel)) {
        throw new TypeError('Invalid suppression channel.');
    }

    if (
        eventType === WEBHOOK_EVENT_TYPE.COMPLAINT ||
        eventType === WEBHOOK_EVENT_TYPE.HARD_BOUNCE
    ) {
        return Object.freeze({
            reviewRequired: true,
            proposedReason:
                eventType === WEBHOOK_EVENT_TYPE.COMPLAINT
                    ? 'complaint'
                    : 'hard_bounce',
            channel,
            verifiedRecipientRequired: true,
            authenticatedDispatchRequired: true,
            persistentFingerprintRequired: true,
            mutationAllowed: false,
            automaticReleaseAllowed: false,
        });
    }

    return Object.freeze({
        reviewRequired: false,
        proposedReason: null,
        mutationAllowed: false,
        automaticReleaseAllowed: false,
    });
}

export async function applyWebhookSuppression() {
    assertWebhookActivationAllowed();
}

export function getWebhookSuppressionCapabilities() {
    return Object.freeze({
        complaintClassification: true,
        hardBounceClassification: true,
        softBounceAutomaticSuppression: false,
        recipientVerificationRequired: true,
        suppressionPersistenceIntegrated: false,
        automaticRelease: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
