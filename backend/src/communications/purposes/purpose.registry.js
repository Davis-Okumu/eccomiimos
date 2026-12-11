import {
    TRUSTED_COMMUNICATION_PURPOSE as PURPOSE,
    COMMUNICATION_RECIPIENT_TYPE as RECIPIENT,
    ISOLATED_AUTHENTICATION_TEMPLATES,
    PURPOSE_REGISTRY_VERSION,
} from './purpose.constants.js';

import {
    assertTemplateCode,
    assertCommunicationChannel,
} from '../communications.policy.js';

const EMAIL = Object.freeze(['email']);
const EMAIL_SMS = Object.freeze(['email', 'sms']);

function definition(
    code,
    purpose,
    recipientType,
    channels,
    domain,
) {
    return Object.freeze({
        code,
        purpose,
        recipientType,
        channels: Object.freeze([...channels]),
        domain,
        registryVersion: PURPOSE_REGISTRY_VERSION,
    });
}

const DEFINITIONS = Object.freeze([
    definition(
        'newsletter_campaign',
        PURPOSE.NEWSLETTER,
        RECIPIENT.SUBSCRIBER,
        EMAIL,
        'newsletter',
    ),
    definition(
        'client_welcome',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'clients',
    ),
    definition(
        'enquiry_received',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL_SMS,
        'enquiries',
    ),
    definition(
        'appointment_confirmed',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL_SMS,
        'appointments',
    ),
    definition(
        'appointment_reminder',
        PURPOSE.REMINDER,
        RECIPIENT.CLIENT,
        EMAIL_SMS,
        'appointments',
    ),
    definition(
        'quotation_available',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'quotations',
    ),
    definition(
        'contract_available',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'contracts',
    ),
    definition(
        'invoice_available',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'invoices',
    ),
    definition(
        'payment_received',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'payments',
    ),
    definition(
        'project_updated',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'projects',
    ),
    definition(
        'milestone_completed',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'milestones',
    ),
    definition(
        'document_available',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.CLIENT,
        EMAIL,
        'documents',
    ),
    definition(
        'admin_new_enquiry',
        PURPOSE.TRANSACTIONAL,
        RECIPIENT.ADMIN,
        EMAIL,
        'enquiries',
    ),
    definition(
        'admin_security_alert',
        PURPOSE.SYSTEM,
        RECIPIENT.ADMIN,
        EMAIL,
        'security',
    ),
]);

const registry = new Map();

for (const item of DEFINITIONS) {
    if (registry.has(item.code)) {
        throw new Error(
            'Duplicate trusted communication template.',
        );
    }

    registry.set(item.code, item);
}

export function isIsolatedAuthenticationTemplate(code) {
    return ISOLATED_AUTHENTICATION_TEMPLATES.includes(code);
}

export function resolveTrustedCommunicationPurpose({
    templateCode,
    channel,
}) {
    const code = assertTemplateCode(templateCode);
    const normalizedChannel =
        assertCommunicationChannel(channel);

    if (isIsolatedAuthenticationTemplate(code)) {
        throw new Error(
            'Authentication templates are isolated.',
        );
    }

    const entry = registry.get(code);

    if (!entry) {
        throw new Error(
            'Communication template is not registered.',
        );
    }

    if (!entry.channels.includes(normalizedChannel)) {
        throw new Error(
            'Template channel is not authorized.',
        );
    }

    return entry;
}

export function listTrustedCommunicationPurposes() {
    return DEFINITIONS;
}
