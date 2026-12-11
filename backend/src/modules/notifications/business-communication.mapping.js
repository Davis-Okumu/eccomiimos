import {
    BUSINESS_NOTIFICATION_EVENTS as EVENT,
} from './business-notification.policy.js';

import {
    resolveTrustedCommunicationPurpose,
} from '../../communications/purposes/purpose.registry.js';

import {
    resolveTrustedPreferenceMapping,
} from '../../communications/preferences/preference.mapping.js';

const mappings = Object.freeze({
    [EVENT.INVOICE_ISSUED]: 'invoice_available',
    [EVENT.APPOINTMENT_CONFIRMED]: 'appointment_confirmed',
    [EVENT.DOCUMENT_SHARED]: 'document_available',
    [EVENT.QUOTATION_ISSUED]: 'quotation_available',
    [EVENT.PROJECT_UPDATED]: 'project_updated',

    // Payment notifications are externally eligible for
    // consideration only when classified as production events.
    [EVENT.ONLINE_PAYMENT_VERIFIED]: 'payment_received',
});

const explicitlyExcluded = new Set([
    EVENT.SANDBOX_PAYMENT_VERIFIED,
    EVENT.SANDBOX_REFUND_COMPLETED,
]);

/**
 * Resolve only registered templates and supported channels.
 * This does not establish domain authorization, recipient
 * consent, delivery eligibility or permission to queue.
 */
export function resolveBusinessCommunicationCandidates(
    eventName,
) {
    if (!Object.values(EVENT).includes(eventName)) {
        throw new TypeError('Unknown business notification event.');
    }

    if (
        explicitlyExcluded.has(eventName) ||
        !Object.hasOwn(mappings, eventName)
    ) {
        return Object.freeze([]);
    }

    const templateCode = mappings[eventName];

    const candidates = [];

    for (const channel of ['email', 'sms']) {
        let classification;

        try {
            classification = resolveTrustedCommunicationPurpose({
                templateCode,
                channel,
            });
        } catch {
            // The registered template may not support this
            // channel. Never add an unsupported channel.
            continue;
        }

        const preference =
            resolveTrustedPreferenceMapping({
                templateCode,
                channel,
            });

        if (
            classification.recipientType !== 'client' ||
            classification.purpose !== 'transactional' ||
            preference.mapped !== true ||
            preference.recipientType !== 'client' ||
            preference.templateCode !== templateCode ||
            preference.channel !== channel ||
            preference.purpose !== classification.purpose
        ) {
            throw new Error(
                'Business communication classification mismatch.',
            );
        }

        candidates.push(Object.freeze({
            eventName,
            templateCode,
            channel,
            purpose: classification.purpose,
            recipientType: 'client',
            notificationType: preference.notificationType,

            domainAuthorizationRequired: true,
            recipientVerificationRequired: true,
            suppressionInspectionRequired: true,
            preferenceInspectionRequired: true,

            deliveryAuthorized: false,
            queueAllowed: false,
        }));
    }

    return Object.freeze(candidates);
}

export const BUSINESS_COMMUNICATION_MAPPING_CAPABILITIES =
    Object.freeze({
        trustedTemplateMapping: true,
        existingPreferenceMappingReused: true,
        sandboxFinancialEventsExcluded: true,
        arbitraryRecipientSelection: false,
        arbitraryTemplateSelection: false,
        externalDeliveryAuthorized: false,
        externalQueueMutationEnabled: false,
    });