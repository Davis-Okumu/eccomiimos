import {
    assertCommunicationChannel,
    normalizeCommunicationRecipient,
} from '../communications.policy.js';

import {
    normalizeConsentOwner,
} from '../consent/consent.policy.js';

export const COMMUNICATION_PURPOSE = Object.freeze({
    TRANSACTIONAL: 'transactional',
    MARKETING: 'marketing',
    NEWSLETTER: 'newsletter',
    REMINDER: 'reminder',
    SYSTEM: 'system',
});

export function assertCommunicationPurpose(value) {
    if (!Object.values(COMMUNICATION_PURPOSE).includes(value)) {
        throw new TypeError('Invalid communication purpose.');
    }

    return value;
}

export function normalizeAccountPreferenceOwner(input) {
    const owner = normalizeConsentOwner(input);

    if (!['admin', 'client'].includes(owner.ownerType)) {
        throw new TypeError('Account owner is required.');
    }

    return owner;
}

export function normalizePreferenceRequest(input) {
    if (!input || typeof input !== 'object') {
        throw new TypeError('Preference request is required.');
    }

    return Object.freeze({
        owner: normalizeAccountPreferenceOwner(input.owner),
        channel: assertCommunicationChannel(input.channel),
        purpose: assertCommunicationPurpose(input.purpose),
    });
}

export function normalizeAccountRecipient(input) {
    if (!input || typeof input !== 'object') {
        throw new TypeError('Account recipient is required.');
    }

    const owner = normalizeAccountPreferenceOwner(input.owner);
    const channel = assertCommunicationChannel(input.channel);

    const recipient = normalizeCommunicationRecipient(
        channel,
        input.recipient,
    );

    if (
        channel === 'in_app' &&
        recipient !== `${owner.ownerType}:${owner.ownerId}`
    ) {
        throw new TypeError('Recipient ownership mismatch.');
    }

    return Object.freeze({
        owner,
        channel,
        recipient,
    });
}

export function resolveDefaultCommunicationPreference({
    channel,
    purpose,
}) {
    assertCommunicationChannel(channel);
    assertCommunicationPurpose(purpose);

    if (
        [
            COMMUNICATION_PURPOSE.MARKETING,
            COMMUNICATION_PURPOSE.NEWSLETTER,
            COMMUNICATION_PURPOSE.REMINDER,
        ].includes(purpose)
    ) {
        return false;
    }

    return channel === 'in_app';
}

export function assertPreferenceEnabled(value) {
    if (typeof value !== 'boolean') {
        throw new TypeError('Preference must be boolean.');
    }

    return value;
}
