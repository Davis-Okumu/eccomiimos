import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
    assertSingleMutation,
    assertDeliveryPublicId,
} from '../delivery/delivery.repository.js';

import {
    assertWebhookActivationAllowed,
    normalizeWebhookAccount,
    assertWebhookFingerprint,
    assertWebhookIdentifier,
} from './webhook.policy.js';

import {
    normalizeWebhookEvent,
} from './webhook.normalization.service.js';

import {
    WEBHOOK_LIMITS,
} from './webhook.constants.js';

function sqlDate(value) {
    return value === null
        ? null
        : value.replace('T', ' ').replace('Z', '');
}

export async function lockExistingWebhookEvent(
    input,
    connection,
) {
    requireDeliveryTransaction(connection);

    const account = normalizeWebhookAccount(input.account);

    assertWebhookFingerprint(input.deduplicationKey);

    if (input.providerEventId !== null) {
        assertWebhookIdentifier(input.providerEventId);
    }

    const rows = await queryRows(
        `
        SELECT
            public_id,
            provider_event_id,
            deduplication_key,
            payload_hash,
            event_type,
            provider_message_id,
            status
        FROM communication_webhook_inbox
        WHERE provider = ?
          AND provider_account_key = ?
          AND (
              deduplication_key = ?
              OR (
                  provider_event_id IS NOT NULL
                  AND provider_event_id = ?
              )
          )
        LIMIT 2
        FOR UPDATE
        `,
        [
            account.provider,
            account.providerAccountKey,
            input.deduplicationKey,
            input.providerEventId,
        ],
        connection,
    );

    if (rows.length > 1) {
        throw new Error('Conflicting webhook identities.');
    }

    return rows[0] ?? null;
}

export async function persistWebhookEvent(input, connection) {
    assertWebhookActivationAllowed();

    requireDeliveryTransaction(connection);

    const account = normalizeWebhookAccount(input.account);

    const event = normalizeWebhookEvent({
        providerEventId: input.event.providerEventId,
        providerMessageId: input.event.providerMessageId,
        eventType: input.event.eventType,
        occurredAt: input.event.occurredAt,
    });

    const payloadHash = assertWebhookFingerprint(
        input.payloadHash,
    );

    const deduplicationKey = assertWebhookFingerprint(
        input.deduplicationKey,
    );

    const candidatePublicId = randomUUID();

    await executeMutation(
        `
        INSERT INTO communication_webhook_inbox (
            public_id,
            provider,
            provider_account_key,
            provider_event_id,
            deduplication_key,
            payload_hash,
            event_type,
            provider_message_id,
            sanitized_payload,
            status,
            available_at,
            occurred_at,
            authenticated_at
        )
        VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?,
            'pending',
            UTC_TIMESTAMP(6),
            ?,
            UTC_TIMESTAMP(6)
        )
        ON DUPLICATE KEY UPDATE
            public_id = public_id
        `,
        [
            candidatePublicId,
            account.provider,
            account.providerAccountKey,
            event.providerEventId,
            deduplicationKey,
            payloadHash,
            event.eventType,
            event.providerMessageId,
            JSON.stringify(event.sanitizedPayload),
            sqlDate(event.occurredAt),
        ],
        connection,
    );

    const existing = await lockExistingWebhookEvent({
        account,
        deduplicationKey,
        providerEventId: event.providerEventId,
    }, connection);

    if (!existing) {
        throw new Error('Webhook persistence could not be verified.');
    }

    if (
        existing.payload_hash !== payloadHash ||
        existing.deduplication_key !== deduplicationKey ||
        existing.provider_event_id !== event.providerEventId ||
        existing.event_type !== event.eventType ||
        existing.provider_message_id !== event.providerMessageId
    ) {
        throw new Error('Conflicting webhook event payload.');
    }

    return Object.freeze({
        publicId: existing.public_id,
        duplicate: existing.public_id !== candidatePublicId,
        status: existing.status,
    });
}

export async function claimWebhookEvent(connection) {
    assertWebhookActivationAllowed();

    requireDeliveryTransaction(connection);

    const rows = await queryRows(
        `
        SELECT
            public_id,
            CAST(lease_version AS CHAR) AS lease_version,
            processing_attempts
        FROM communication_webhook_inbox
        WHERE status IN ('pending', 'retry_wait')
          AND available_at <= UTC_TIMESTAMP(6)
          AND processing_attempts < ?
        ORDER BY available_at, id
        LIMIT 1
        FOR UPDATE SKIP LOCKED
        `,
        [WEBHOOK_LIMITS.maximumProcessingAttempts],
        connection,
    );

    if (rows.length === 0) {
        return null;
    }

    if (rows.length !== 1) {
        throw new Error('Unexpected webhook claim cardinality.');
    }

    const row = rows[0];
    const leaseToken = randomUUID();

    const result = await executeMutation(
        `
        UPDATE communication_webhook_inbox
        SET
            status = 'processing',
            lease_token = ?,
            lease_version = lease_version + 1,
            lease_expires_at = TIMESTAMPADD(
                SECOND, ?, UTC_TIMESTAMP(6)
            ),
            processing_attempts = processing_attempts + 1
        WHERE public_id = ?
          AND lease_version = ?
          AND status IN ('pending', 'retry_wait')
          AND available_at <= UTC_TIMESTAMP(6)
          AND processing_attempts < ?
        `,
        [
            leaseToken,
            WEBHOOK_LIMITS.defaultLeaseSeconds,
            row.public_id,
            row.lease_version,
            WEBHOOK_LIMITS.maximumProcessingAttempts,
        ],
        connection,
    );

    assertSingleMutation(result);

    return Object.freeze({
        publicId: row.public_id,
        leaseToken,
        leaseVersion: (
            BigInt(row.lease_version) + 1n
        ).toString(),
    });
}

export async function lockWebhookLease(input, connection) {
    requireDeliveryTransaction(connection);

    assertDeliveryPublicId(input.publicId);
    assertDeliveryPublicId(input.leaseToken);

    if (
        typeof input.leaseVersion !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(input.leaseVersion) ||
        BigInt(input.leaseVersion) > 18446744073709551615n
    ) {
        throw new TypeError('Invalid webhook lease version.');
    }

    const rows = await queryRows(
        `
        SELECT
            public_id,
            provider,
            provider_account_key,
            provider_message_id,
            event_type,
            processing_attempts
        FROM communication_webhook_inbox
        WHERE public_id = ?
          AND status = 'processing'
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [
            input.publicId,
            input.leaseToken,
            input.leaseVersion,
        ],
        connection,
    );

    return rows[0] ?? null;
}

export async function recoverExpiredWebhookLeases(connection) {
    assertWebhookActivationAllowed();

    requireDeliveryTransaction(connection);

    const result = await executeMutation(
        `
        UPDATE communication_webhook_inbox
        SET
            status = 'quarantined',
            lease_token = NULL,
            lease_expires_at = NULL,
            processed_at = UTC_TIMESTAMP(6),
            failure_code = 'LEASE_EXPIRED'
        WHERE status = 'processing'
          AND lease_expires_at <= UTC_TIMESTAMP(6)
        ORDER BY lease_expires_at, id
        LIMIT 100
        `,
        [],
        connection,
    );

    return Object.freeze({
        quarantinedCount: result.affectedRows,
    });
}
