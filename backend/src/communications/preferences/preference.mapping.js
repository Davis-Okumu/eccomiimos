import {
    NOTIFICATION_TYPE,
} from '../../constants/notification.constants.js';

import {
    resolveTrustedCommunicationPurpose,
} from '../purposes/purpose.registry.js';

const MAPPINGS = Object.freeze({
    client_welcome: NOTIFICATION_TYPE.ACCOUNT,

    enquiry_received: NOTIFICATION_TYPE.ENQUIRY,

    appointment_confirmed:
        NOTIFICATION_TYPE.APPOINTMENT,

    appointment_reminder:
        NOTIFICATION_TYPE.APPOINTMENT,

    quotation_available:
        NOTIFICATION_TYPE.QUOTATION,

    contract_available:
        NOTIFICATION_TYPE.CONTRACT,

    invoice_available:
        NOTIFICATION_TYPE.INVOICE,

    payment_received:
        NOTIFICATION_TYPE.PAYMENT,

    project_updated:
        NOTIFICATION_TYPE.PROJECT,

    milestone_completed:
        NOTIFICATION_TYPE.MILESTONE,

    document_available:
        NOTIFICATION_TYPE.DOCUMENT,

    admin_new_enquiry:
        NOTIFICATION_TYPE.ENQUIRY,

    admin_security_alert:
        NOTIFICATION_TYPE.SECURITY,
});

const VALID_NOTIFICATION_TYPES = new Set(
    Object.values(NOTIFICATION_TYPE),
);

for (const notificationType of Object.values(MAPPINGS)) {
    if (!VALID_NOTIFICATION_TYPES.has(notificationType)) {
        throw new Error(
            'Invalid trusted notification preference mapping.',
        );
    }
}

/**
 * Resolve a notification preference category from an
 * authoritative communication template.
 *
 * The caller cannot independently select a notification
 * type, purpose or recipient account category.
 */
export function resolveTrustedPreferenceMapping({
    templateCode,
    channel,
}) {
    const classification =
        resolveTrustedCommunicationPurpose({
            templateCode,
            channel,
        });

    const mapped = Object.prototype.hasOwnProperty.call(
        MAPPINGS,
        classification.code,
    );

    const notificationType = mapped
        ? MAPPINGS[classification.code]
        : null;

    if (
        mapped &&
        !VALID_NOTIFICATION_TYPES.has(notificationType)
    ) {
        throw new Error(
            'Invalid notification preference category.',
        );
    }

    return Object.freeze({
        templateCode: classification.code,
        purpose: classification.purpose,
        recipientType: classification.recipientType,
        notificationType,
        channel,
        mapped,
    });
}

export function listTrustedPreferenceMappings() {
    return Object.freeze(
        Object.entries(MAPPINGS).map(
            ([templateCode, notificationType]) =>
                Object.freeze({
                    templateCode,
                    notificationType,
                }),
        ),
    );
}

export function getPreferenceMappingCapabilities() {
    return Object.freeze({
        serverControlledMapping: true,
        callerSelectedNotificationType: false,
        unknownMappingAllowed: false,
        preferenceSubstitutesForConsent: false,
        completeDomainMapping: true,
        registeredTemplateCount:
            Object.keys(MAPPINGS).length,
        authenticationTemplateMapping: false,
        newsletterTemplateMapping: false,
        marketingTemplateMapping: false,
        deliveryAuthorization: false,
    });
}
