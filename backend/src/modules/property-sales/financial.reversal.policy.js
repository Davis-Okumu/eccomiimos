import { z } from 'zod';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
    moneyUnits,
} from './commercial.policy.js';

import {
    formatDepositMoney,
} from './reservation.deposit.policy.js';

import {
    deriveInstallmentStatus,
    assertInstallmentEvidence,
} from './installment.payment.policy.js';

import {
    REFUND_STATUS,
} from '../../constants/payment.constants.js';

const reversalSchema = z.object({
    proofToken: z.string().min(1).max(256),
    allocationId: z.string().uuid(),
    saleRowVersion: z.string().regex(
        /^[1-9][0-9]{0,19}$/,
    ),
    reasonCode: z.enum([
        'incorrect_allocation',
        'duplicate_accounting',
        'financial_correction',
    ]),
}).strict();

export function validateFinancialReversal(input) {
    const result = reversalSchema.safeParse(input);

    if (!result.success) {
        throw new BadRequestError(
            'Invalid financial reversal request.',
        );
    }

    return Object.freeze({
        proofToken: result.data.proofToken,
        allocationId: normalizePublicId(
            result.data.allocationId,
        ),
        saleRowVersion: normalizeDatabaseId(
            result.data.saleRowVersion,
        ),
        reasonCode: result.data.reasonCode,
    });
}

export function calculateInstallmentReversal(
    installment,
    evidence,
    allocation,
) {
    const state = assertInstallmentEvidence(
        installment,
        evidence,
    );

    if (
        allocation.reversed_at !== null ||
        normalizeDatabaseId(
            allocation.sale_installment_id,
        ) !== state.id
    ) {
        throw new BadRequestError(
            'Allocation cannot be reversed.',
        );
    }

    const amount = moneyUnits(
        allocation.allocated_amount,
    );

    if (
        amount <= 0n ||
        amount > state.paidAmount
    ) {
        throw new Error(
            'Invalid reversal accounting amount.',
        );
    }

    const matching = evidence.filter(row =>
        normalizeDatabaseId(row.id) ===
            normalizeDatabaseId(allocation.id) &&
        row.reversed_at === null &&
        moneyUnits(row.allocated_amount) === amount &&
        normalizeDatabaseId(row.payment_id) ===
            normalizeDatabaseId(allocation.payment_id),
    );

    if (matching.length !== 1) {
        throw new Error(
            'Allocation evidence mismatch.',
        );
    }

    const nextPaid = state.paidAmount - amount;

    return Object.freeze({
        reversedAmount: formatDepositMoney(amount),
        installmentAmount: formatDepositMoney(
            state.amount,
        ),
        previousPaidAmount: formatDepositMoney(
            state.paidAmount,
        ),
        nextPaidAmount: formatDepositMoney(nextPaid),
        outstandingAmount: formatDepositMoney(
            state.amount - nextPaid,
        ),
        previousStatus: state.status,
        nextStatus: deriveInstallmentStatus(
            state.amount,
            nextPaid,
        ),
    });
}

export function assertRefundActivityResolved(refunds) {
    if (!Array.isArray(refunds)) {
        throw new TypeError(
            'Refund evidence required.',
        );
    }

    const terminalWithoutRefund = [
        REFUND_STATUS.REJECTED,
        REFUND_STATUS.FAILED,
        REFUND_STATUS.CANCELLED,
    ];

    for (const refund of refunds) {
        if (
            !terminalWithoutRefund.includes(
                refund.status,
            ) ||
            refund.completed_at !== null
        ) {
            throw new BadRequestError(
                'Refund activity requires financial reconciliation.',
            );
        }
    }

    return true;
}

export function assertCancellationFinanciallyClear({
    installments,
    allocations,
    unresolvedFinancialObligations,
}) {
    if (
        !Array.isArray(installments) ||
        installments.length === 0 ||
        !Array.isArray(allocations) ||
        unresolvedFinancialObligations !== false
    ) {
        throw new BadRequestError(
            'Financial clearance required before cancellation.',
        );
    }

    for (const installment of installments) {
        if (
            moneyUnits(installment.paid_amount) !== 0n ||
            installment.status !== 'pending' ||
            installment.paid_at !== null
        ) {
            throw new BadRequestError(
                'Sale contains unsettled financial obligations.',
            );
        }
    }

    if (allocations.some(row =>
        row.reversed_at === null,
    )) {
        throw new BadRequestError(
            'Active allocations prevent cancellation.',
        );
    }

    return true;
}
