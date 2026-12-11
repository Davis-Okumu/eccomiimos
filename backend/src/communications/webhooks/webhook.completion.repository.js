import {
    executeMutation,
} from '../../database/query.js';

import {
    requireDeliveryTransaction,
    normalizeDeliveryId,
    assertSingleMutation,
} from '../delivery/delivery.repository.js';

import {
    lockWebhookLease,
} from './webhook.repository.js';

import {
    assertWebhookActivationAllowed,
    assertWebhookRecord,
} from './webhook.policy.js';

import {
    WEBHOOK_LIMITS,
} from './webhook.constants.js';

const FINAL_STATUSES = Object.freeze([
    'processed',
    'ignored',
    'quarantined',
    'failed',
]);

const FAILURE_CODES = Object.freeze([
    'DISPATCH_NOT_FOUND',
    'DISPATCH_CONFLICT',
    'RECONCILIATION_REQUIRED',
    'SUPPRESSION_REVIEW_REQUIRED',
    'ATTEMPTS_EXHAUSTED',
    'INVALID_EVENT',
]);

function normalizeFailureCode(value) {
    if (value === null) {
        return null;
    }

    if (!FAILURE_CODES.includes(value)) {
        throw new TypeError('Invalid webhook failure code.');
    }

    return value;
}

export async function completeWebhookLease(
    input,
    connection,
) {
    assertWebhookActivationAllowed();
    requireDeliveryTransaction(connection);

    assertWebhookRecord(input, [
        'lease',
        'status',
        'dispatchRecordId',
        'failureCode',
    ]);

    if (!FINAL_STATUSES.includes(input.status)) {
        throw new TypeError('Invalid webhook completion status.');
    }

    const failureCode = normalizeFailureCode(
        input.failureCode ?? null,
    );

    const dispatchRecordId =
        input.dispatchRecordId == null
            ? null
            : normalizeDeliveryId(input.dispatchRecordId);

    if (
        ['processed', 'ignored'].includes(input.status) &&
        failureCode !== null
    ) {
        throw new TypeError(
            'Successful completion cannot contain a failure code.',
        );
    }

    if (
        ['quarantined', 'failed'].includes(input.status) &&
        failureCode === null
    ) {
        throw new TypeError(
            'Unsuccessful completion requires a failure code.',
        );
    }

    const current = await lockWebhookLease(
        input.lease,
        connection,
    );

    if (!current) {
        throw new Error('Webhook lease unavailable.');
    }

    const result = await executeMutation(
        `
        UPDATE communication_webhook_inbox
        SET
            status = ?,
            dispatch_record_id = ?,
            failure_code = ?,
            processed_at = UTC_TIMESTAMP(6),
            lease_token = NULL,
            lease_expires_at = NULL
        WHERE public_id = ?
          AND status = 'processing'
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            input.status,
            dispatchRecordId,
            failureCode,
            input.lease.publicId,
            input.lease.leaseToken,
            input.lease.leaseVersion,
        ],
        connection,
    );

    assertSingleMutation(result);

    return Object.freeze({
        publicId: input.lease.publicId,
        status: input.status,
        completed: true,
    });
}

export async function scheduleWebhookRetry(
    input,
    connection,
) {
    assertWebhookActivationAllowed();
    requireDeliveryTransaction(connection);

    assertWebhookRecord(input, [
        'lease',
        'failureCode',
    ]);

    const failureCode = normalizeFailureCode(
        input.failureCode,
    );

    if (failureCode !== 'DISPATCH_NOT_FOUND') {
        throw new Error(
            'Automatic retry is restricted to missing associations.',
        );
    }

    const current = await lockWebhookLease(
        input.lease,
        connection,
    );

    if (!current) {
        throw new Error('Webhook lease unavailable.');
    }

    const attempts = Number(current.processing_attempts);

    if (
        !Number.isSafeInteger(attempts) ||
        attempts < 1
    ) {
        throw new Error('Invalid webhook processing attempt count.');
    }

    if (attempts >= WEBHOOK_LIMITS.maximumProcessingAttempts) {
        return completeWebhookLease({
            lease: input.lease,
            status: 'quarantined',
            dispatchRecordId: null,
            failureCode: 'ATTEMPTS_EXHAUSTED',
        }, connection);
    }

    const delaySeconds = Math.min(
        WEBHOOK_LIMITS.maximumRetrySeconds,
        WEBHOOK_LIMITS.defaultRetrySeconds *
            (2 ** (attempts - 1)),
    );

    const result = await executeMutation(
        `
        UPDATE communication_webhook_inbox
        SET
            status = 'retry_wait',
            available_at = TIMESTAMPADD(
                SECOND, ?, UTC_TIMESTAMP(6)
            ),
            failure_code = ?,
            lease_token = NULL,
            lease_expires_at = NULL,
            processed_at = NULL
        WHERE public_id = ?
          AND status = 'processing'
          AND lease_token = ?
          AND lease_version = ?
          AND lease_expires_at > UTC_TIMESTAMP(6)
        `,
        [
            delaySeconds,
            failureCode,
            input.lease.publicId,
            input.lease.leaseToken,
            input.lease.leaseVersion,
        ],
        connection,
    );

    assertSingleMutation(result);

    return Object.freeze({
        publicId: input.lease.publicId,
        status: 'retry_wait',
        delaySeconds,
        completed: false,
    });
}
