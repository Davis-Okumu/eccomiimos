import {
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    resolveTrustedCommunicationPurpose,
} from './purpose.registry.js';

export function assertTrustedMessageClassification({
    templateCode,
    channel,
    messageType,
    clientId = null,
    administratorId = null,
}) {
    const definition = resolveTrustedCommunicationPurpose({
        templateCode,
        channel,
    });

    if (messageType === 'authentication') {
        throw new Error(
            'Authentication communication is isolated.',
        );
    }

    if (messageType !== definition.purpose) {
        throw new Error(
            'Message purpose does not match its template.',
        );
    }

    const hasClient = clientId !== null;
    const hasAdministrator = administratorId !== null;

    if (hasClient === hasAdministrator) {
        throw new Error(
            'Exactly one communication account owner is required.',
        );
    }

    const ownerType = hasClient ? 'client' : 'admin';

    if (ownerType !== definition.recipientType) {
        throw new Error(
            'Template recipient type mismatch.',
        );
    }

    const ownerId = normalizeCommunicationDatabaseId(
        hasClient ? clientId : administratorId,
    );

    return Object.freeze({
        templateCode: definition.code,
        purpose: definition.purpose,
        domain: definition.domain,
        channel,
        owner: Object.freeze({
            ownerType,
            ownerId,
        }),
        registryVersion: definition.registryVersion,
    });
}

export function getTrustedPurposeCapabilities() {
    return Object.freeze({
        templateClassification: true,
        channelRestriction: true,
        accountTypeRestriction: true,
        authenticationIsolation: true,
        domainAuthorization: false,
        marketingAuthorization: false,
        newsletterAuthorization: false,
        deliveryAuthorization: false,
    });
}
