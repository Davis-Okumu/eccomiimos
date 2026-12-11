import {
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    assertCommunicationPublicId,
    assertCommunicationChannel,
    assertCommunicationStatus,
    assertCommunicationStatusTransition,
    normalizeCommunicationDatabaseId,
    assertCommunicationInteger,
} from '../communications.policy.js';

import {
    COMMUNICATION_LIMITS,
} from '../communications.constants.js';

import {
    PROTECTED_MESSAGE_POLICY,
    assertGeneralMessageType,
    requireMessageTransaction,
    createProtectedRecipientReference,
    normalizeMessageOwner,
    toMessageSqlDate,
} from './message.policy.js';

import {
    openProtectedCommunicationMessage,
} from '../security/message-protection.service.js';

const METADATA_FIELDS = `
    public_id,
    CAST(template_id AS CHAR) AS template_id,
    CAST(client_id AS CHAR) AS client_id,
    CAST(administrator_id AS CHAR) AS administrator_id,
    channel,
    message_type,
    status,
    priority,
    attempt_count,
    max_attempts,
    DATE_FORMAT(
        scheduled_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS scheduled_at,
    DATE_FORMAT(
        expires_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS expires_at,
    DATE_FORMAT(
        created_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS created_at
`;

function mapMessageMetadata(row) {
    if (!row) {
        return null;
    }

    return Object.freeze({
        publicId: assertCommunicationPublicId(row.public_id),
        templateId: normalizeCommunicationDatabaseId(
            row.template_id,
        ),
        ...normalizeMessageOwner({
            clientId: row.client_id,
            administratorId: row.administrator_id,
        }),
        channel: assertCommunicationChannel(row.channel),
        messageType: assertGeneralMessageType(row.message_type),
        status: assertCommunicationStatus(row.status),
        priority: assertCommunicationInteger(
            row.priority,
            0,
            COMMUNICATION_LIMITS.priority,
        ),
        attemptCount: assertCommunicationInteger(
            row.attempt_count,
            0,
            4294967295,
        ),
        maxAttempts: assertCommunicationInteger(
            row.max_attempts,
            1,
            COMMUNICATION_LIMITS.maxAttempts,
        ),
        scheduledAt: row.scheduled_at,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
    });
}

export async function findProtectedMessageMetadata(
    publicId,
    executor,
) {
    const id = assertCommunicationPublicId(publicId);

    const row = await queryOne(
        `
        SELECT ${METADATA_FIELDS}
        FROM communication_messages
        WHERE public_id = ?
          AND BINARY recipient = ?
          AND template_id IS NOT NULL
          AND subject IS NULL
        `,
        [
            id,
            createProtectedRecipientReference(id),
        ],
        executor,
    );

    return mapMessageMetadata(row);
}

export async function lockProtectedMessage(
    publicId,
    connection,
) {
    requireMessageTransaction(connection);

    const id = assertCommunicationPublicId(publicId);

    const row = await queryOne(
        `
        SELECT
            ${METADATA_FIELDS},
            encrypted_payload
        FROM communication_messages
        WHERE public_id = ?
          AND BINARY recipient = ?
          AND template_id IS NOT NULL
          AND subject IS NULL
        FOR UPDATE
        `,
        [
            id,
            createProtectedRecipientReference(id),
        ],
        connection,
    );

    if (!row) {
        return null;
    }

    return Object.freeze({
        metadata: mapMessageMetadata(row),
        encryptedPayload: row.encrypted_payload,
    });
}

export async function insertProtectedMessage(
    {
        publicId,
        templateId,
        clientId,
        administratorId,
        channel,
        messageType,
        encryptedPayload,
        priority,
        maxAttempts,
        scheduledAt,
        expiresAt,
    },
    connection,
) {
    requireMessageTransaction(connection);

    const id = assertCommunicationPublicId(publicId);

    const normalizedTemplateId =
        normalizeCommunicationDatabaseId(templateId);

    const owner = normalizeMessageOwner({
        clientId,
        administratorId,
    });

    assertCommunicationChannel(channel);
    assertGeneralMessageType(messageType);

    assertCommunicationInteger(
        priority,
        0,
        COMMUNICATION_LIMITS.priority,
    );

    assertCommunicationInteger(
        maxAttempts,
        1,
        COMMUNICATION_LIMITS.maxAttempts,
    );

    // Authenticate the ciphertext and its associations before
    // allowing the repository to persist it.
    openProtectedCommunicationMessage({
        encryptedPayload,
        publicId: id,
        templateId: normalizedTemplateId,
        ...owner,
        channel,
        messageType,
    });

    const scheduled = toMessageSqlDate(scheduledAt);
    const expiration = toMessageSqlDate(expiresAt);

    if (expiration <= scheduled) {
        throw new TypeError('Invalid message expiration.');
    }

    const result = await executeMutation(
        `
        INSERT INTO communication_messages (
            public_id,
            template_id,
            client_id,
            administrator_id,
            channel,
            message_type,
            recipient,
            subject,
            encrypted_payload,
            status,
            priority,
            attempt_count,
            max_attempts,
            scheduled_at,
            next_attempt_at,
            sent_at,
            expires_at
        )
        VALUES (
            ?, ?, ?, ?, ?, ?, ?,
            NULL, ?, ?, ?, 0, ?, ?,
            NULL, NULL, ?
        )
        `,
        [
            id,
            normalizedTemplateId,
            owner.clientId,
            owner.administratorId,
            channel,
            messageType,
            createProtectedRecipientReference(id),
            encryptedPayload,
            PROTECTED_MESSAGE_POLICY.initialStatus,
            priority,
            maxAttempts,
            scheduled,
            expiration,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Protected message insertion was not confirmed.',
        );
    }

    return findProtectedMessageMetadata(id, connection);
}

export async function cancelProtectedDraft(
    publicId,
    connection,
) {
    requireMessageTransaction(connection);

    const id = assertCommunicationPublicId(publicId);

    assertCommunicationStatusTransition(
        'draft',
        'cancelled',
    );

    const result = await executeMutation(
        `
        UPDATE communication_messages
        SET
            status = 'cancelled',
            encrypted_payload = NULL,
            next_attempt_at = NULL,
            updated_at = UTC_TIMESTAMP(6)
        WHERE public_id = ?
          AND BINARY recipient = ?
          AND template_id IS NOT NULL
          AND subject IS NULL
          AND BINARY status = 'draft'
          AND attempt_count = 0
          AND sent_at IS NULL
        `,
        [
            id,
            createProtectedRecipientReference(id),
        ],
        connection,
    );

    if (![0, 1].includes(result.affectedRows)) {
        throw new Error(
            'Unexpected protected message cancellation result.',
        );
    }

    return result.affectedRows === 1;
}
