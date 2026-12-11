import {
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

import {
    AUTH_DELIVERY_CHANNELS,
    AUTH_DELIVERY_STATUS,
    AUTH_DELIVERY_POLICY,
    isAuthDeliveryType,
    isCredentialDeliveryType,
} from './auth-delivery.constants.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function resolveAccountAssociation(
    actorType,
    accountId,
) {
    getIdentityTables(actorType);

    if (
        !/^[1-9]\d*$/.test(String(accountId))
    ) {
        throw new TypeError(
            'Invalid authentication account identifier.',
        );
    }

    return {
        administratorId:
            actorType === 'admin'
                ? String(accountId)
                : null,

        clientId:
            actorType === 'client'
                ? String(accountId)
                : null,
    };
}

export function insertAuthDeliveryMessage(
    {
        messageId,
        actorType,
        accountId,
        messageType,
        recipient,
        subject,
        encryptedPayload,
        priority,
        ttlSeconds,
    },
    connection,
) {
    requireTransaction(connection);

    const {
        administratorId,
        clientId,
    } = resolveAccountAssociation(
        actorType,
        accountId,
    );

    if (!isAuthDeliveryType(messageType)) {
        throw new TypeError(
            'Invalid authentication delivery type.',
        );
    }

    if (
        !Number.isSafeInteger(priority) ||
        priority < 0 ||
        priority > 65535
    ) {
        throw new TypeError(
            'Invalid authentication delivery priority.',
        );
    }

    if (
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < 1 ||
        ttlSeconds >
            AUTH_DELIVERY_POLICY.maximumLifetimeSeconds
    ) {
        throw new TypeError(
            'Invalid authentication delivery lifetime.',
        );
    }

    if (
        typeof encryptedPayload !== 'string' ||
        !/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
            .test(encryptedPayload)
    ) {
        throw new TypeError(
            'An encrypted authentication payload is required.',
        );
    }

    return executeMutation(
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
            expires_at,
            created_at,
            updated_at
        )
        VALUES (
            ?,
            NULL,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            ?,
            0,
            ?,
            UTC_TIMESTAMP(6),
            UTC_TIMESTAMP(6),
            TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            ),
            UTC_TIMESTAMP(6),
            UTC_TIMESTAMP(6)
        )
        `,
        [
            messageId,
            clientId,
            administratorId,
            AUTH_DELIVERY_CHANNELS.EMAIL,
            messageType,
            recipient,
            subject,
            encryptedPayload,
            AUTH_DELIVERY_STATUS.PENDING,
            priority,
            AUTH_DELIVERY_POLICY.maximumAttempts,
            ttlSeconds,
        ],
        connection,
    );
}

export function cancelPendingAuthDeliveries(
    {
        actorType,
        accountId,
        messageType,
    },
    connection,
) {
    requireTransaction(connection);

    resolveAccountAssociation(
        actorType,
        accountId,
    );

    if (!isCredentialDeliveryType(messageType)) {
        throw new TypeError(
            'Only credential deliveries can be superseded.',
        );
    }

    const ownerColumn =
        actorType === 'admin'
            ? 'administrator_id'
            : 'client_id';

    const otherOwnerColumn =
        actorType === 'admin'
            ? 'client_id'
            : 'administrator_id';

    return executeMutation(
        `
        UPDATE communication_messages

        SET
            status = ?,
            encrypted_payload = NULL,
            next_attempt_at = NULL,
            updated_at = UTC_TIMESTAMP(6)

        WHERE ${ownerColumn} = ?
          AND ${otherOwnerColumn} IS NULL
          AND channel = ?
          AND message_type = ?
          AND status = ?
          AND sent_at IS NULL
        `,
        [
            AUTH_DELIVERY_STATUS.CANCELLED,
            String(accountId),
            AUTH_DELIVERY_CHANNELS.EMAIL,
            messageType,
            AUTH_DELIVERY_STATUS.PENDING,
        ],
        connection,
    );
}
