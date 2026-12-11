import { randomUUID } from 'node:crypto';

import {
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    assertCommunicationChannel,
} from '../communications.policy.js';

import {
    normalizeConsentRecord,
    normalizeConsentOwner,
    assertConsentPurpose,
    assertRecipientFingerprint,
    assertFingerprintVersion,
} from './consent.policy.js';

import {
    CONSENT_DECISION,
} from './consent.constants.js';

function ownerColumn(ownerType) {
    switch (ownerType) {
        case 'admin':
            return 'administrator_id';

        case 'client':
            return 'client_id';

        case 'subscriber':
            return 'subscriber_id';

        default:
            throw new TypeError('Invalid consent owner.');
    }
}

export async function appendRecipientConsent(input, executor) {
    if (!executor || typeof executor.execute !== 'function') {
        throw new TypeError('A database executor is required.');
    }

    const record = normalizeConsentRecord(input);

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO communication_recipient_consents (
            public_id,
            administrator_id,
            client_id,
            subscriber_id,
            channel,
            purpose,
            recipient_fingerprint,
            fingerprint_version,
            decision,
            source,
            policy_version,
            occurred_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))
        `,
        [
            publicId,

            record.owner.ownerType === 'admin'
                ? record.owner.ownerId
                : null,

            record.owner.ownerType === 'client'
                ? record.owner.ownerId
                : null,

            record.owner.ownerType === 'subscriber'
                ? record.owner.ownerId
                : null,

            record.channel,
            record.purpose,
            record.fingerprint,
            record.fingerprintVersion,
            record.decision,
            record.source,
            record.policyVersion,
        ],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error('Consent record could not be persisted.');
    }

    return Object.freeze({
        publicId,
        decision: record.decision,
        channel: record.channel,
        purpose: record.purpose,
    });
}

export async function findLatestRecipientConsent(input, executor) {
    const owner = normalizeConsentOwner(input.owner);

    const column = ownerColumn(owner.ownerType);

    const row = await queryOne(
        `
        SELECT
            public_id,
            decision,
            policy_version
        FROM communication_recipient_consents
        WHERE ${column} = ?
          AND channel = ?
          AND purpose = ?
          AND recipient_fingerprint = ?
          AND fingerprint_version = ?
        ORDER BY id DESC
        LIMIT 1
        `,
        [
            owner.ownerId,
            assertCommunicationChannel(input.channel),
            assertConsentPurpose(input.purpose),
            assertRecipientFingerprint(input.fingerprint),
            assertFingerprintVersion(input.fingerprintVersion),
        ],
        executor,
    );

    if (!row) {
        return Object.freeze({
            decision: CONSENT_DECISION.UNKNOWN,
            policyVersion: null,
        });
    }

    if (
        row.decision !== CONSENT_DECISION.OPTED_IN &&
        row.decision !== CONSENT_DECISION.OPTED_OUT
    ) {
        throw new Error('Invalid stored consent decision.');
    }

    return Object.freeze({
        decision: row.decision,
        policyVersion: row.policy_version,
    });
}
