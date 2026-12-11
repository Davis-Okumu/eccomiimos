import {
    queryOne,
} from '../../database/query.js';

import {
    normalizeAccountPreferenceOwner,
    normalizePreferenceRequest,
} from './preference.policy.js';

import {
    assertCommunicationChannel,
    normalizeCommunicationRecipient,
} from '../communications.policy.js';

function accountTable(ownerType) {
    switch (ownerType) {
        case 'admin':
            return 'administrators';

        case 'client':
            return 'clients';

        default:
            throw new TypeError('Unsupported account owner.');
    }
}

function ownerColumn(ownerType) {
    switch (ownerType) {
        case 'admin':
            return 'administrator_id';

        case 'client':
            return 'client_id';

        default:
            throw new TypeError('Unsupported account owner.');
    }
}

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError('Transaction connection is required.');
    }
}

export async function findAccountRecipient(
    input,
    executor,
    { lock = false } = {},
) {
    const owner = normalizeAccountPreferenceOwner(input.owner);
    const channel = assertCommunicationChannel(input.channel);

    if (typeof lock !== 'boolean') {
        throw new TypeError('Invalid recipient locking option.');
    }

    if (lock) {
        requireTransaction(executor);
    }

    const table = accountTable(owner.ownerType);

    const row = await queryOne(
        `
        SELECT
            email,
            phone,
            status,
            CASE
                WHEN email_verified_at IS NOT NULL THEN 1
                ELSE 0
            END AS email_verified,
            CASE
                WHEN phone_verified_at IS NOT NULL THEN 1
                ELSE 0
            END AS phone_verified
        FROM ${table}
        WHERE id = ?
          AND archived_at IS NULL
        LIMIT 1
        ${lock ? 'FOR UPDATE' : ''}
        `,
        [owner.ownerId],
        executor,
    );

    if (!row || row.status !== 'active') {
        return null;
    }

    let recipient;
    let verified;

    switch (channel) {
        case 'email':
            recipient = row.email;
            verified = row.email_verified === 1;
            break;

        case 'sms':
            recipient = row.phone;
            verified = row.phone_verified === 1;
            break;

        case 'in_app':
            recipient = `${owner.ownerType}:${owner.ownerId}`;
            verified = true;
            break;

        default:
            throw new TypeError('Unsupported recipient channel.');
    }

    if (!recipient || !verified) {
        return null;
    }

    try {
        recipient = normalizeCommunicationRecipient(
            channel,
            recipient,
        );
    } catch {
        return null;
    }

    return Object.freeze({
        owner,
        channel,
        recipient,
        verified: true,
    });
}

export async function findStoredCommunicationPreference(
    input,
    executor,
) {
    const request = normalizePreferenceRequest(input);

    // Notification type and communication purpose are distinct.
    // No automatic mapping is permitted.

    if (
        typeof input.notificationType !== 'string' ||
        !/^[a-z][a-z0-9_]{0,49}$/.test(input.notificationType)
    ) {
        return null;
    }

    const column = ownerColumn(request.owner.ownerType);

    const row = await queryOne(
        `
        SELECT is_enabled
        FROM notification_preferences
        WHERE ${column} = ?
          AND BINARY notification_type = ?
          AND BINARY channel = ?
        LIMIT 1
        `,
        [
            request.owner.ownerId,
            input.notificationType,
            request.channel,
        ],
        executor,
    );

    if (!row) {
        return null;
    }

    if (![0, 1].includes(row.is_enabled)) {
        throw new Error('Invalid stored communication preference.');
    }

    return row.is_enabled === 1;
}
