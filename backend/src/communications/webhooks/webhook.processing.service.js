import {
    queryRows,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
} from '../delivery/delivery.repository.js';

import {
    assertWebhookIdentifier,
    assertWebhookEventType,
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

import {
    WEBHOOK_EVENT_TYPE,
} from './webhook.constants.js';

export async function inspectWebhookDispatchAssociation(
    input,
    connection,
) {
    requireDeliveryTransaction(connection);

    const provider = assertWebhookIdentifier(input.provider, 100);

    const providerAccountKey = assertWebhookIdentifier(
        input.providerAccountKey,
        100,
    );

    const providerMessageId = assertWebhookIdentifier(
        input.providerMessageId,
    );

    const rows = await queryRows(
        `
        SELECT
            d.public_id AS dispatch_public_id,
            d.status AS dispatch_status,
            d.attempt_number,
            j.public_id AS job_public_id,
            j.status AS job_status,
            j.channel,
            j.attempt_count
        FROM communication_dispatch_records AS d
        INNER JOIN communication_delivery_jobs AS j
            ON j.id = d.delivery_job_id
        INNER JOIN communication_messages AS m
            ON m.id = j.message_id
        WHERE d.provider = ?
          AND d.provider_account_key = ?
          AND d.provider_message_id = ?
          AND d.dispatch_started_at IS NOT NULL
          AND m.channel = j.channel
          AND m.template_id IS NOT NULL
          AND m.subject IS NULL
          AND BINARY LEFT(m.recipient, 13) = 'protected:v1:'
          AND m.message_type NOT IN (
              'email_verification',
              'password_reset'
          )
        LIMIT 2
        `,
        [
            provider,
            providerAccountKey,
            providerMessageId,
        ],
        connection,
    );

    if (rows.length > 1) {
        throw new Error('Ambiguous webhook dispatch association.');
    }

    if (rows.length === 0) {
        return null;
    }

    const row = rows[0];

    return Object.freeze({
        dispatchPublicId: row.dispatch_public_id,
        dispatchStatus: row.dispatch_status,
        jobPublicId: row.job_public_id,
        jobStatus: row.job_status,
        channel: row.channel,
        latestAttempt:
            Number(row.attempt_number) === Number(row.attempt_count),
    });
}

export function classifyWebhookReconciliation({
    eventType,
    association,
}) {
    assertWebhookEventType(eventType);

    if (!association || association.latestAttempt !== true) {
        return Object.freeze({
            action: 'review',
            reason: 'DISPATCH_CONFLICT',
            mutationAllowed: false,
            automaticRetryAllowed: false,
        });
    }

    let targetStatus = null;

    if (eventType === WEBHOOK_EVENT_TYPE.DELIVERED) {
        targetStatus = 'delivered';
    } else if (eventType === WEBHOOK_EVENT_TYPE.ACCEPTED) {
        targetStatus = 'accepted';
    } else if (
        eventType === WEBHOOK_EVENT_TYPE.FAILED ||
        eventType === WEBHOOK_EVENT_TYPE.HARD_BOUNCE
    ) {
        targetStatus = 'failed';
    }

    const terminal = [
        'delivered',
        'failed',
        'cancelled',
        'expired',
    ].includes(association.jobStatus);

    if (terminal) {
        return Object.freeze({
            action: targetStatus === association.jobStatus
                ? 'duplicate'
                : 'review',
            reason: 'TERMINAL_DELIVERY_STATE',
            mutationAllowed: false,
            automaticRetryAllowed: false,
        });
    }

    if (
        targetStatus === null ||
        !['accepted', 'uncertain'].includes(
            association.jobStatus,
        ) ||
        !['accepted', 'uncertain'].includes(
            association.dispatchStatus,
        )
    ) {
        return Object.freeze({
            action: 'review',
            reason: 'RECONCILIATION_REQUIRED',
            mutationAllowed: false,
            automaticRetryAllowed: false,
        });
    }

    return Object.freeze({
        action: 'reconcile',
        targetStatus,
        reason: 'PROVIDER_EVENT_REVIEW',
        mutationAllowed: false,
        automaticRetryAllowed: false,
    });
}

export async function processWebhookEvent() {
    assertWebhookActivationAllowed();
}

export function getWebhookProcessingCapabilities() {
    return Object.freeze({
        providerScopedAssociationInspection: true,
        protectedMessageFiltering: true,
        latestAttemptInspection: true,
        terminalStateProtection: true,
        reconciliationClassification: true,
        atomicDeliveryMutation: false,
        automaticResend: false,
        runtimeVerified: false,
        processingActivationReady: false,
    });
}
