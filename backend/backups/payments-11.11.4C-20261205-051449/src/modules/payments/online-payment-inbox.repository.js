import { randomUUID } from 'node:crypto';

import {
    withTransaction,
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeInboxEvent,
    classifyInboxDuplicate,
    assertInboxBatchLimit,
} from './online-payment-inbox.policy.js';

export function createPaymentInboxRepository({
    transaction = withTransaction,
    selectOne = queryOne,
    mutate = executeMutation,
} = {}) {
    async function enqueueUnique(input) {
        const event = normalizeInboxEvent(input);

        return transaction(async connection => {
            const publicId = randomUUID();

            await mutate(
                `INSERT INTO payment_webhook_events (
                    public_id,
                    provider,
                    external_event_id,
                    payload_hash,
                    sanitized_payload,
                    signature_verified,
                    status,
                    attempt_count
                ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)
                ON DUPLICATE KEY UPDATE id = id`,
                [
                    publicId,
                    event.provider,
                    event.identity,
                    event.payloadHash,
                    JSON.stringify(event),
                    event.signatureVerified ? 1 : 0,
                ],
                connection,
            );

            const existing = await selectOne(
                `SELECT
                    id,
                    public_id AS publicId,
                    provider,
                    external_event_id AS externalEventId,
                    payload_hash AS payloadHash,
                    status
                 FROM payment_webhook_events
                 WHERE provider = ?
                   AND external_event_id = ?
                 FOR UPDATE`,
                [event.provider, event.identity],
                connection,
            );

            if (!existing) {
                throw new Error('Webhook persistence not confirmed.');
            }

            if (existing.publicId === publicId) {
                return Object.freeze({
                    inserted: true,
                    conflict: false,
                });
            }

            const disposition = classifyInboxDuplicate(
                existing,
                event,
            );

            if (disposition === 'conflict') {
                await mutate(
                    `UPDATE payment_webhook_events
                     SET failure_code = 'EVIDENCE_CONFLICT'
                     WHERE id = ?`,
                    [existing.id],
                    connection,
                );

                return Object.freeze({
                    inserted: false,
                    conflict: true,
                });
            }

            return Object.freeze({
                inserted: false,
                conflict: false,
            });
        });
    }

    async function processNext({
        applyEvent,
    }) {
        if (typeof applyEvent !== 'function') {
            throw new Error('Transactional event processor required.');
        }

        return transaction(async connection => {
            const row = await selectOne(
                `SELECT
                    id,
                    provider,
                    external_event_id AS externalEventId,
                    payload_hash AS payloadHash,
                    sanitized_payload AS payload,
                    signature_verified AS signatureVerified
                 FROM payment_webhook_events
                 WHERE status = 'pending'
                   AND failure_code IS NULL
                   AND attempt_count < 10
                 ORDER BY id
                 LIMIT 1
                 FOR UPDATE SKIP LOCKED`,
                [],
                connection,
            );

            if (!row) {
                return Object.freeze({
                    processed: false,
                });
            }

            const payload = typeof row.payload === 'string'
                ? JSON.parse(row.payload)
                : row.payload;

            const event = normalizeInboxEvent(payload);

            if (
                event.identity !== row.externalEventId ||
                event.provider !== row.provider ||
                event.payloadHash !== row.payloadHash ||
                Number(row.signatureVerified) !==
                    Number(event.signatureVerified)
            ) {
                throw new Error('Stored webhook integrity mismatch.');
            }

            // The processor must perform database-only work
            // using this exact transaction connection.

            await applyEvent(event, connection);

            const result = await mutate(
                `UPDATE payment_webhook_events
                 SET status = 'processed',
                     attempt_count = attempt_count + 1,
                     processed_at = UTC_TIMESTAMP(6),
                     failure_code = NULL
                 WHERE id = ?
                   AND status = 'pending'
                   AND failure_code IS NULL`,
                [row.id],
                connection,
            );

            if (result.affectedRows !== 1) {
                throw new Error('Webhook completion not confirmed.');
            }

            return Object.freeze({
                processed: true,
            });
        });
    }

    async function processBatch({
        applyEvent,
        limit = 25,
        signal,
    } = {}) {
        assertInboxBatchLimit(limit);

        let processed = 0;

        while (
            processed < limit &&
            !signal?.aborted
        ) {
            const result = await processNext({
                applyEvent,
            });

            if (!result.processed) {
                break;
            }

            processed++;
        }

        return Object.freeze({
            processed,
            aborted: signal?.aborted === true,
        });
    }

    return Object.freeze({
        enqueueUnique,
        processNext,
        processBatch,
    });
}