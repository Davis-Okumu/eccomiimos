import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    assertCommunicationStatusTransition,
} from '../communications.policy.js';

import {
    requireDeliveryTransaction,
    normalizeDeliveryId,
    assertSingleMutation,
} from './delivery.repository.js';

import {
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

import {
    assertGeneralMessageType,
} from '../messages/message.policy.js';

const MESSAGE_SYNC_ACTIVATION = Object.freeze({
    enabled: false,
    campaignIntegrationComplete: false,
    runtimeVerified: false,
});

function assertMessageSyncActivationAllowed() {
    assertDeliveryActivationAllowed();

    if (!MESSAGE_SYNC_ACTIVATION.enabled) {
        throw new Error(
            'Delivery message synchronization is disabled.',
        );
    }
}

function normalizeAttemptCount(value) {
    const count = Number(value);

    if (
        !Number.isSafeInteger(count) ||
        count < 0 ||
        count > 20
    ) {
        throw new TypeError(
            'Invalid delivery message attempt count.',
        );
    }

    return count;
}

/**
 * Resolve the associated message from authoritative database
 * rows rather than accepting caller-supplied message state.
 *
 * The delivery job must already be locked by the caller.
 */
export async function lockDeliveryMessage(
    jobId,
    connection,
) {
    requireDeliveryTransaction(connection);

    const id = normalizeDeliveryId(jobId);

    const rows = await queryRows(
        `
        SELECT
            CAST(j.id AS CHAR) AS job_id,
            CAST(m.id AS CHAR) AS message_id,
            j.status AS job_status,
            j.channel AS job_channel,
            j.attempt_count AS job_attempt_count,
            j.max_attempts AS job_max_attempts,
            m.status AS message_status,
            m.channel AS message_channel,
            m.message_type,
            m.attempt_count AS message_attempt_count,
            m.max_attempts AS message_max_attempts,
            m.sent_at IS NOT NULL AS already_sent,
            m.template_id IS NOT NULL AS has_template,
            m.subject IS NULL AS subject_protected,
            BINARY LEFT(m.recipient, 13) =
                'protected:v1:' AS recipient_protected
        FROM communication_delivery_jobs j
        INNER JOIN communication_messages m
            ON m.id = j.message_id
        WHERE j.id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [id],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Delivery message association unavailable.',
        );
    }

    const row = rows[0];

    assertGeneralMessageType(row.message_type);

    if (
        row.job_channel !== row.message_channel ||
        !['email', 'sms'].includes(row.job_channel) ||
        Number(row.has_template) !== 1 ||
        Number(row.subject_protected) !== 1 ||
        Number(row.recipient_protected) !== 1
    ) {
        throw new Error(
            'Protected delivery message association rejected.',
        );
    }

    const jobAttemptCount = normalizeAttemptCount(
        row.job_attempt_count,
    );

    const messageAttemptCount = normalizeAttemptCount(
        row.message_attempt_count,
    );

    const jobMaxAttempts = normalizeAttemptCount(
        row.job_max_attempts,
    );

    const messageMaxAttempts = normalizeAttemptCount(
        row.message_max_attempts,
    );

    if (
        jobMaxAttempts < 1 ||
        jobMaxAttempts !== messageMaxAttempts ||
        jobAttemptCount > jobMaxAttempts ||
        messageAttemptCount > jobAttemptCount
    ) {
        throw new Error(
            'Delivery message attempt accounting conflict.',
        );
    }

    return Object.freeze({
        jobId: normalizeDeliveryId(row.job_id),
        messageId: normalizeDeliveryId(row.message_id),
        jobStatus: row.job_status,
        messageStatus: row.message_status,
        messageType: row.message_type,
        channel: row.job_channel,
        attemptCount: jobAttemptCount,
        messageAttemptCount,
        maxAttempts: jobMaxAttempts,
        alreadySent: Number(row.already_sent) === 1,
    });
}

/**
 * Synchronize a confirmed provider outcome after the dispatch
 * and delivery job mutations, within the same transaction.
 */
export async function synchronizeConfirmedDeliveryMessage(
    jobId,
    connection,
) {
    assertMessageSyncActivationAllowed();
    requireDeliveryTransaction(connection);

    const association = await lockDeliveryMessage(
        jobId,
        connection,
    );

    if (
        !['accepted', 'delivered'].includes(
            association.jobStatus,
        )
    ) {
        throw new Error(
            'Confirmed delivery job status required.',
        );
    }

    if (association.attemptCount < 1) {
        throw new Error(
            'Confirmed delivery requires an attempt.',
        );
    }

    const target =
        association.jobStatus === 'delivered'
            ? 'delivered'
            : 'sent';

    /*
     * Only known processing/sent messages may be
     * synchronized by this operation.
     *
     * Draft, cancelled, failed and expired messages must
     * never be silently resurrected.
     */
    if (
        !['processing', 'sent'].includes(
            association.messageStatus,
        )
    ) {
        throw new Error(
            'Message status is incompatible with delivery.',
        );
    }

    if (association.messageStatus === 'processing') {
        assertCommunicationStatusTransition(
            'processing',
            'sent',
        );

        const sentResult = await executeMutation(
            `
            UPDATE communication_messages
            SET
                status = 'sent',
                attempt_count = ?,
                sent_at = COALESCE(
                    sent_at,
                    UTC_TIMESTAMP(6)
                ),
                next_attempt_at = NULL
            WHERE id = ?
              AND status = 'processing'
              AND attempt_count = ?
              AND max_attempts = ?
              AND channel = ?
              AND template_id IS NOT NULL
              AND subject IS NULL
              AND BINARY LEFT(recipient, 13) =
                  'protected:v1:'
            `,
            [
                association.attemptCount,
                association.messageId,
                association.messageAttemptCount,
                association.maxAttempts,
                association.channel,
            ],
            connection,
        );

        assertSingleMutation(sentResult);
    } else if (
        !association.alreadySent ||
        association.messageAttemptCount !==
            association.attemptCount
    ) {
        throw new Error(
            'Existing sent message accounting conflict.',
        );
    }

    if (target === 'delivered') {
        assertCommunicationStatusTransition(
            'sent',
            'delivered',
        );

        const deliveredResult = await executeMutation(
            `
            UPDATE communication_messages
            SET
                status = 'delivered',
                next_attempt_at = NULL
            WHERE id = ?
              AND status = 'sent'
              AND sent_at IS NOT NULL
              AND attempt_count = ?
              AND max_attempts = ?
              AND channel = ?
            `,
            [
                association.messageId,
                association.attemptCount,
                association.maxAttempts,
                association.channel,
            ],
            connection,
        );

        assertSingleMutation(deliveredResult);
    }

    return Object.freeze({
        messageId: association.messageId,
        status: target,
        attemptCount: association.attemptCount,
        synchronized: true,
        campaignSynchronizationComplete: false,
        deliveryAuthorized: false,
    });
}


/**
 * Synchronize terminal delivery outcomes without
 * resurrecting previously sent or delivered messages.
 *
 * Must execute inside the transaction that persists
 * the associated terminal delivery job.
 */
export async function synchronizeTerminalDeliveryMessage(
    jobId,
    connection,
) {
    assertMessageSyncActivationAllowed();
    requireDeliveryTransaction(connection);

    const association = await lockDeliveryMessage(
        jobId,
        connection,
    );

    if (
        !['failed', 'expired', 'cancelled'].includes(
            association.jobStatus,
        )
    ) {
        throw new Error(
            'Terminal delivery job status required.',
        );
    }

    if (association.alreadySent) {
        throw new Error(
            'Previously sent message cannot be terminated.',
        );
    }

    const target = association.jobStatus;

    if (association.messageStatus === target) {
        if (
            association.messageAttemptCount !==
            association.attemptCount
        ) {
            throw new Error(
                'Terminal message attempt accounting conflict.',
            );
        }

        return Object.freeze({
            messageId: association.messageId,
            status: target,
            synchronized: true,
            changed: false,
            campaignSynchronizationComplete: false,
            deliveryAuthorized: false,
        });
    }

    if (
        !['pending', 'processing'].includes(
            association.messageStatus,
        )
    ) {
        throw new Error(
            'Message cannot accept terminal delivery status.',
        );
    }

    assertCommunicationStatusTransition(
        association.messageStatus,
        target,
    );

    const result = await executeMutation(
        `
        UPDATE communication_messages
        SET
            status = ?,
            attempt_count = ?,
            next_attempt_at = NULL
        WHERE id = ?
          AND status = ?
          AND attempt_count = ?
          AND max_attempts = ?
          AND channel = ?
          AND sent_at IS NULL
          AND template_id IS NOT NULL
          AND subject IS NULL
          AND BINARY LEFT(recipient, 13) =
              'protected:v1:'
        `,
        [
            target,
            association.attemptCount,
            association.messageId,
            association.messageStatus,
            association.messageAttemptCount,
            association.maxAttempts,
            association.channel,
        ],
        connection,
    );

    assertSingleMutation(result);

    return Object.freeze({
        messageId: association.messageId,
        status: target,
        synchronized: true,
        changed: true,
        campaignSynchronizationComplete: false,
        deliveryAuthorized: false,
    });
}

export function getDeliveryMessageSyncCapabilities() {
    return Object.freeze({
        authoritativeMessageAssociation: true,
        protectedMessageValidation: true,
        messageAttemptAccounting: true,
        confirmedAcceptanceSynchronization: true,
        confirmedDeliverySynchronization: true,
        terminalMessageResurrectionProhibited: true,
        callerOwnedTransactionRequired: true,
        campaignSynchronizationComplete: false,
        retrySynchronizationComplete: false,
        terminalFailureSynchronizationComplete: false,
        terminalMessageMutationPrepared: true,
        terminalMessageAttemptAccounting: true,
        activationReady: false,
        runtimeVerified: false,
        deliveryAuthorized: false,
    });
}
