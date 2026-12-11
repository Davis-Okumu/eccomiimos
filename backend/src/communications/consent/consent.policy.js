import {
    assertCommunicationChannel,
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    CONSENT_DECISION,
    CONSENT_PURPOSE,
    CONSENT_SOURCE,
    CONSENT_POLICY_VERSION,
    RECIPIENT_FINGERPRINT_VERSION,
} from './consent.constants.js';

export function assertRecipientFingerprint(value) {
    if (
        typeof value !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value)
    ) {
        throw new TypeError('Invalid recipient fingerprint.');
    }

    return value;
}

export function assertFingerprintVersion(value) {
    if (value !== RECIPIENT_FINGERPRINT_VERSION) {
        throw new TypeError('Unsupported fingerprint version.');
    }

    return value;
}

export function assertConsentPurpose(value) {
    if (!Object.values(CONSENT_PURPOSE).includes(value)) {
        throw new TypeError('Unsupported consent purpose.');
    }

    return value;
}

export function assertConsentDecision(value) {
    if (
        value !== CONSENT_DECISION.OPTED_IN &&
        value !== CONSENT_DECISION.OPTED_OUT
    ) {
        throw new TypeError('Invalid consent decision.');
    }

    return value;
}

export function assertConsentSource(value) {
    if (!Object.values(CONSENT_SOURCE).includes(value)) {
        throw new TypeError('Invalid consent source.');
    }

    return value;
}

export function normalizeConsentOwner(owner) {
    if (!owner || typeof owner !== 'object') {
        throw new TypeError('Consent owner is required.');
    }

    const ownerType = owner.ownerType;

    if (!['admin', 'client', 'subscriber'].includes(ownerType)) {
        throw new TypeError('Invalid consent owner type.');
    }

    const ownerId = normalizeCommunicationDatabaseId(owner.ownerId);

    return Object.freeze({
        ownerType,
        ownerId,
    });
}

export function normalizeConsentRecord(input) {
    if (!input || typeof input !== 'object') {
        throw new TypeError('Consent record is required.');
    }

    return Object.freeze({
        owner: normalizeConsentOwner(input.owner),

        channel: assertCommunicationChannel(input.channel),

        purpose: assertConsentPurpose(input.purpose),

        fingerprint: assertRecipientFingerprint(input.fingerprint),

        fingerprintVersion: assertFingerprintVersion(
            input.fingerprintVersion,
        ),

        decision: assertConsentDecision(input.decision),

        source: assertConsentSource(input.source),

        policyVersion: CONSENT_POLICY_VERSION,
    });
}

export function hasAffirmativeConsent(decision) {
    return decision === CONSENT_DECISION.OPTED_IN;
}
