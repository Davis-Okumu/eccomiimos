import { createHash } from 'node:crypto';

import {
    decimalToMinor,
    minorToDecimal,
} from './online-payment.policy.js';

export const REFUND_EXECUTION_ENABLED = false;

export function createRefundReference(
    paymentPublicId,
    idempotencyKey,
) {
    if (
        typeof paymentPublicId !== 'string' ||
        typeof idempotencyKey !== 'string' ||
        !/^[a-zA-Z0-9_-]{16,100}$/.test(idempotencyKey)
    ) {
        throw new Error('Invalid refund identity.');
    }

    const digest = createHash('sha256')
        .update(JSON.stringify([
            paymentPublicId.toLowerCase(),
            idempotencyKey,
        ]))
        .digest('hex')
        .slice(0, 48);

    return `RF-${digest}`;
}

export function assertRefundAmount({
    originalAmount,
    requestedAmountMinor,
    refunds = [],
}) {
    const originalMinor = decimalToMinor(originalAmount);

    if (
        !Number.isSafeInteger(requestedAmountMinor) ||
        requestedAmountMinor <= 0
    ) {
        throw new Error('Invalid refund amount.');
    }

    let reservedMinor = 0n;

    for (const refund of refunds) {
        // Only explicitly cancelled or rejected requests
        // release reservations. Unknown and failed states
        // require reconciliation before releasing funds.
        if (
            ['cancelled', 'rejected'].includes(refund.status)
        ) {
            continue;
        }

        reservedMinor += BigInt(
            decimalToMinor(refund.amount),
        );
    }

    const remaining =
        BigInt(originalMinor) - reservedMinor;

    if (
        remaining < 0n ||
        BigInt(requestedAmountMinor) > remaining
    ) {
        throw new Error('Refund exceeds available amount.');
    }

    return Object.freeze({
        amount: minorToDecimal(requestedAmountMinor),
        amountMinor: requestedAmountMinor,
        fullRefund:
            BigInt(requestedAmountMinor) ===
            BigInt(originalMinor),
    });
}

export function assertRefundDecision({
    requestedBy,
    decidingAdministrator,
    currentStatus,
    decision,
}) {
    if (
        !requestedBy ||
        !decidingAdministrator ||
        String(requestedBy) ===
            String(decidingAdministrator)
    ) {
        throw new Error(
            'Independent refund approval is required.',
        );
    }

    if (
        !['requested', 'under_review'].includes(currentStatus)
    ) {
        throw new Error(
            'Refund cannot be decided in its current state.',
        );
    }

    if (!['approved', 'rejected'].includes(decision)) {
        throw new Error('Invalid refund decision.');
    }

    return decision;
}

export function assertRefundExecutionEnabled() {
    if (REFUND_EXECUTION_ENABLED !== true) {
        throw new Error(
            'External refund execution is unavailable.',
        );
    }
}