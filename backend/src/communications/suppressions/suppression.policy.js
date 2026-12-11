import {
    assertCommunicationChannel,
} from '../communications.policy.js';

import {
    assertRecipientFingerprint,
    assertFingerprintVersion,
} from '../consent/consent.policy.js';

export const SUPPRESSION_SCOPE = Object.freeze({
    ALL: 'all',
    MARKETING: 'marketing',
});

export const SUPPRESSION_REASON = Object.freeze({
    UNSUBSCRIBED: 'unsubscribed',
    COMPLAINT: 'complaint',
    HARD_BOUNCE: 'hard_bounce',
    INVALID_RECIPIENT: 'invalid_recipient',
    ADMINISTRATIVE_BLOCK: 'administrative_block',
});

export const SUPPRESSION_SOURCE = Object.freeze({
    RECIPIENT_REQUEST: 'recipient_request',
    PROVIDER_EVENT: 'provider_event',
    ADMINISTRATOR: 'administrator',
    SYSTEM: 'system',
});

export function assertSuppressionScope(value) {
    if (!Object.values(SUPPRESSION_SCOPE).includes(value)) {
        throw new TypeError('Invalid suppression scope.');
    }

    return value;
}

export function normalizeSuppression(input) {
    if (!input || typeof input !== 'object') {
        throw new TypeError('Suppression input is required.');
    }

    const scope = assertSuppressionScope(input.scope);

    if (!Object.values(SUPPRESSION_REASON).includes(input.reason)) {
        throw new TypeError('Invalid suppression reason.');
    }

    if (!Object.values(SUPPRESSION_SOURCE).includes(input.source)) {
        throw new TypeError('Invalid suppression source.');
    }

    if (
        input.reason === SUPPRESSION_REASON.UNSUBSCRIBED &&
        scope !== SUPPRESSION_SCOPE.MARKETING
    ) {
        throw new TypeError(
            'Unsubscribe suppression must use marketing scope.',
        );
    }

    return Object.freeze({
        channel: assertCommunicationChannel(input.channel),

        fingerprint: assertRecipientFingerprint(input.fingerprint),

        fingerprintVersion: assertFingerprintVersion(
            input.fingerprintVersion,
        ),

        scope,
        reason: input.reason,
        source: input.source,
    });
}
