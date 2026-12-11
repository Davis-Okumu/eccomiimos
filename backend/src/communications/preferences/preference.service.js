import {
    normalizePreferenceRequest,
    normalizeAccountRecipient,
    resolveDefaultCommunicationPreference,
} from './preference.policy.js';

import {
    findAccountRecipient,
    findStoredCommunicationPreference,
} from './preference.repository.js';

export async function verifyAccountCommunicationRecipient(
    input,
    executor,
    options = {},
) {
    const requested = normalizeAccountRecipient(input);

    const stored = await findAccountRecipient(
        requested,
        executor,
        options,
    );

    return Boolean(
        stored &&
        stored.verified === true &&
        stored.recipient === requested.recipient
    );
}

export async function resolveAccountCommunicationPreference(
    input,
    executor,
) {
    const request = normalizePreferenceRequest(input);

    const stored = await findStoredCommunicationPreference(
        {
            ...request,
            notificationType: input.notificationType,
        },
        executor,
    );

    if (stored !== null) {
        return Object.freeze({
            enabled: stored,
            source: 'stored',
        });
    }

    return Object.freeze({
        enabled: resolveDefaultCommunicationPreference(request),
        source: 'default',
    });
}

export function getCommunicationPreferenceCapabilities() {
    return Object.freeze({
        accountRecipientVerification: true,
        notificationPreferenceLookup: true,
        independentPurposePreferences: false,
        publicMutationEnabled: false,
        administratorMutationEnabled: false,
        clientMutationEnabled: false,
    });
}
