import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
    normalizeDeliveryId,
    assertSingleMutation,
} from '../delivery/delivery.repository.js';

import {
    assertDeliveryTransition,
} from '../delivery/delivery.policy.js';

import {
    normalizeWebhookAccount,
    assertWebhookIdentifier,
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

const PROTECTED_TYPES = Object.freeze([
    'client_welcome',
    'enquiry_received',
    'appointment_confirmed',
    'appointment_reminder',
    'quotation_available',
    'contract_available',
    'invoice_available',
    'payment_received',
    'project_updated',
    'milestone_completed',
    'document_available',
    'admin_new_enquiry',
    'admin_security_alert',
]);

export async function lockWebhookDispatch(
    input,
    connection,
) {
    requireDeliveryTransaction(connection);

    const account = normalizeWebhookAccount(input.account);

    const providerMessageId = assertWebhookIdentifier(
        input.providerMessageId,
    );

    // Locate the parent job before acquiring dispatch locks.
    const references = await queryRows(
        `
        SELECT
            CAST(delivery_job_id AS CHAR) AS job_id
        FROM communication_dispatch_records
        WHERE provider = ?
          AND provider_account_key = ?
          AND provider_message_id = ?
        LIMIT 2
        `,
        [
            account.provider,
            account.providerAccountKey,
            providerMessageId,
        ],
        connection,
    );

    if (references.length > 1) {
        throw new Error('Ambiguous dispatch identity.');
    }

    if (references.length === 0) {
        return null;
    }

    const jobId = normalizeDeliveryId(
        references[0].job_id,
    );

    const jobs = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            CAST(message_id AS CHAR) AS message_id,
            public_id,
            channel,
            status,
            attempt_count
        FROM communication_delivery_jobs
        WHERE id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [jobId],
        connection,
    );

    if (
        jobs.length !== 1 ||
        jobs[0].channel !== account.channel
    ) {
        throw new Error('Webhook account channel conflict.');
    }

    const job = jobs[0];

    const messages = await queryRows(
        `
        SELECT
            message_type,
            channel,
            status,
            template_id IS NOT NULL AS has_template,
            subject IS NULL AS subject_protected,
            BINARY LEFT(recipient, 13) =
                'protected:v1:' AS recipient_protected
        FROM communication_messages
        WHERE id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [job.message_id],
        connection,
    );

    if (messages.length !== 1) {
        throw new Error('Protected message unavailable.');
    }

    const message = messages[0];

    if (
        !PROTECTED_TYPES.includes(message.message_type) ||
        message.channel !== job.channel ||
        Number(message.has_template) !== 1 ||
        Number(message.subject_protected) !== 1 ||
        Number(message.recipient_protected) !== 1
    ) {
        throw new Error('Protected message association rejected.');
    }

    const dispatches = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            attempt_number,
            status,
            dispatch_started_at
        FROM communication_dispatch_records
        WHERE delivery_job_id = ?
          AND provider = ?
          AND provider_account_key = ?
          AND provider_message_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [
            jobId,
            account.provider,
            account.providerAccountKey,
            providerMessageId,
        ],
        connection,
    );

    if (dispatches.length !== 1) {
        throw new Error('Dispatch association changed.');
    }

    const dispatch = dispatches[0];

    return Object.freeze({
        jobId,
        jobPublicId: job.public_id,
        jobStatus: job.status,
        messageId: normalizeDeliveryId(job.message_id),
        messageStatus: message.status,
        dispatchRecordId: normalizeDeliveryId(
            dispatch.internal_id,
        ),
        dispatchPublicId: dispatch.public_id,
        dispatchStatus: dispatch.status,
        dispatchStarted: dispatch.dispatch_started_at !== null,
        latestAttempt:
            Number(dispatch.attempt_number) ===
            Number(job.attempt_count),
        channel: job.channel,
    });
}

export function classifyLockedWebhookOutcome(
    eventType,
    association,
) {
    if (
        !association ||
        association.latestAttempt !== true ||
        association.dispatchStarted !== true
    ) {
        return Object.freeze({
            action: 'quarantine',
            reason: 'DISPATCH_CONFLICT',
        });
    }

    if (
        eventType === 'complaint' ||
        eventType === 'hard_bounce'
    ) {
        return Object.freeze({
            action: 'quarantine',
            reason: 'SUPPRESSION_REVIEW_REQUIRED',
        });
    }

    const target =
        eventType === 'delivered'
            ? 'delivered'
            : eventType === 'accepted'
                ? 'accepted'
                : null;

    if (target === null) {
        return Object.freeze({
            action: 'quarantine',
            reason: 'RECONCILIATION_REQUIRED',
        });
    }

    if (
        association.jobStatus === target &&
        association.dispatchStatus === target
    ) {
        return Object.freeze({
            action: 'ignore',
            reason: 'DUPLICATE_OUTCOME',
        });
    }

    if (
        eventType === 'accepted' &&
        association.jobStatus === 'delivered' &&
        association.dispatchStatus === 'delivered'
    ) {
        return Object.freeze({
            action: 'ignore',
            reason: 'OLDER_ACCEPTANCE_EVENT',
        });
    }

    if (
        !['accepted', 'uncertain'].includes(
            association.jobStatus,
        ) ||
        !['accepted', 'uncertain'].includes(
            association.dispatchStatus,
        ) ||
        !['processing', 'sent'].includes(
            association.messageStatus,
        )
    ) {
        return Object.freeze({
            action: 'quarantine',
            reason: 'DISPATCH_CONFLICT',
        });
    }

    if (association.jobStatus !== target) {
        assertDeliveryTransition(
            association.jobStatus,
            target,
        );
    }

    return Object.freeze({
        action: 'reconcile',
        targetStatus: target,
    });
}

export async function reconcileLockedWebhookOutcome(
    input,
    connection,
) {
    assertWebhookActivationAllowed();
    requireDeliveryTransaction(connection);

    // Reacquire and validate authoritative rows.
    // Never trust caller-supplied status snapshots.
    const association = await lockWebhookDispatch({
        account: input.account,
        providerMessageId: input.providerMessageId,
    }, connection);

    const classification = classifyLockedWebhookOutcome(
        input.eventType,
        association,
    );

    if (classification.action !== 'reconcile') {
        throw new Error('Webhook outcome is not reconcilable.');
    }

    const target = classification.targetStatus;

    if (association.dispatchStatus !== target) {
        const dispatchResult = await executeMutation(
            `
            UPDATE communication_dispatch_records
            SET
                status = ?,
                retry_safe = 0,
                failure_code = NULL,
                provider_responded_at = COALESCE(
                    provider_responded_at,
                    UTC_TIMESTAMP(6)
                ),
                resolved_at = UTC_TIMESTAMP(6)
            WHERE id = ?
              AND status = ?
              AND dispatch_started_at IS NOT NULL
            `,
            [
                target,
                association.dispatchRecordId,
                association.dispatchStatus,
            ],
            connection,
        );

        assertSingleMutation(dispatchResult);
    }

    if (association.jobStatus !== target) {
        const jobResult = await executeMutation(
            `
            UPDATE communication_delivery_jobs
            SET
                status = ?,
                accepted_at = COALESCE(
                    accepted_at,
                    UTC_TIMESTAMP(6)
                ),
                delivered_at = CASE
                    WHEN ? = 'delivered'
                    THEN UTC_TIMESTAMP(6)
                    ELSE delivered_at
                END,
                completed_at = CASE
                    WHEN ? = 'delivered'
                    THEN UTC_TIMESTAMP(6)
                    ELSE NULL
                END,
                last_failure_code = NULL
            WHERE id = ?
              AND status = ?
              AND lease_token IS NULL
              AND lease_owner IS NULL
              AND lease_expires_at IS NULL
            `,
            [
                target,
                target,
                target,
                association.jobId,
                association.jobStatus,
            ],
            connection,
        );

        assertSingleMutation(jobResult);
    }

    const messageTarget =
        target === 'delivered' ? 'delivered' : 'sent';

    if (association.messageStatus !== messageTarget) {
        const messageResult = await executeMutation(
            `
            UPDATE communication_messages
            SET
                status = ?,
                sent_at = COALESCE(
                    sent_at,
                    UTC_TIMESTAMP(6)
                ),
                next_attempt_at = NULL
            WHERE id = ?
              AND status = ?
              AND template_id IS NOT NULL
              AND subject IS NULL
              AND BINARY LEFT(recipient, 13) = 'protected:v1:'
            `,
            [
                messageTarget,
                association.messageId,
                association.messageStatus,
            ],
            connection,
        );

        assertSingleMutation(messageResult);
    }

    return Object.freeze({
        dispatchRecordId: association.dispatchRecordId,
        jobPublicId: association.jobPublicId,
        status: target,
        reconciled: true,
    });
}
