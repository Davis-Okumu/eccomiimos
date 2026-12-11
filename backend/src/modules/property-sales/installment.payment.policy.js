import { z } from 'zod';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
    normalizeMoney,
    moneyUnits,
} from './commercial.policy.js';

import {
    formatDepositMoney,
} from './reservation.deposit.policy.js';

export const INSTALLMENT_PAYMENT_STATUS =
    Object.freeze({
        PENDING: 'pending',
        PARTIALLY_PAID: 'partially_paid',
        PAID: 'paid',
    });

export const INSTALLMENT_PAYMENT_LIMITS =
    Object.freeze({
        maximumInstallments: 120,
        maximumAllocations: 10000,
    });

const allocationSchema = z.object({
    proofToken: z.string().min(1).max(256),
    paymentId: z.string().uuid(),
    installmentId: z.string().regex(
        /^[1-9][0-9]{0,19}$/,
    ),
    saleRowVersion: z.string().regex(
        /^[1-9][0-9]{0,19}$/,
    ),
    amount: z.string().regex(
        /^[0-9]{1,15}(\.[0-9]{1,4})?$/,
    ),
}).strict();

export function validateInstallmentAllocation(input) {
    const result = allocationSchema.safeParse(input);

    if (!result.success) {
        throw new BadRequestError(
            'Invalid installment allocation request.',
        );
    }

    const amount = normalizeMoney(
        result.data.amount,
    );

    if (moneyUnits(amount) <= 0n) {
        throw new BadRequestError(
            'Allocation amount must be positive.',
        );
    }

    return Object.freeze({
        proofToken: result.data.proofToken,
        paymentId: normalizePublicId(
            result.data.paymentId,
        ),
        installmentId: normalizeDatabaseId(
            result.data.installmentId,
        ),
        saleRowVersion: normalizeDatabaseId(
            result.data.saleRowVersion,
        ),
        amount,
    });
}

export function deriveInstallmentStatus(
    amount,
    paidAmount,
) {
    if (
        typeof amount !== 'bigint' ||
        typeof paidAmount !== 'bigint' ||
        amount <= 0n ||
        paidAmount < 0n ||
        paidAmount > amount
    ) {
        throw new Error(
            'Invalid installment accounting state.',
        );
    }

    if (paidAmount === 0n) {
        return INSTALLMENT_PAYMENT_STATUS.PENDING;
    }

    if (paidAmount === amount) {
        return INSTALLMENT_PAYMENT_STATUS.PAID;
    }

    return INSTALLMENT_PAYMENT_STATUS.PARTIALLY_PAID;
}

export function assertInstallmentAccounting(row) {
    const amount = moneyUnits(row.amount);
    const paidAmount = moneyUnits(row.paid_amount);

    const status = deriveInstallmentStatus(
        amount,
        paidAmount,
    );

    if (
        row.status !== status ||
        (
            status === INSTALLMENT_PAYMENT_STATUS.PAID
                ? row.paid_at == null
                : row.paid_at !== null
        )
    ) {
        throw new Error(
            'Installment accounting requires reconciliation.',
        );
    }

    return Object.freeze({
        id: normalizeDatabaseId(row.id),
        amount,
        paidAmount,
        outstandingAmount: amount - paidAmount,
        status,
    });
}

export function assertInstallmentEvidence(
    installment,
    allocations,
) {
    if (
        !Array.isArray(allocations) ||
        allocations.length >
            INSTALLMENT_PAYMENT_LIMITS.maximumAllocations
    ) {
        throw new Error(
            'Invalid installment allocation inventory.',
        );
    }

    const state = assertInstallmentAccounting(
        installment,
    );

    const ids = new Set();

    let allocated = 0n;

    for (const allocation of allocations) {
        const id = normalizeDatabaseId(
            allocation.id,
        );

        if (ids.has(id)) {
            throw new Error(
                'Duplicate allocation evidence.',
            );
        }

        ids.add(id);

        if (allocation.reversed_at !== null) {
            continue;
        }

        const amount = moneyUnits(
            allocation.allocated_amount,
        );

        if (amount <= 0n) {
            throw new Error(
                'Invalid active allocation amount.',
            );
        }

        allocated += amount;
    }

    if (allocated !== state.paidAmount) {
        throw new Error(
            'Installment balance does not match allocation evidence.',
        );
    }

    return state;
}

export function calculateInstallmentSettlement(
    state,
    requestedAmount,
    availablePaymentAmount,
) {
    const requested = moneyUnits(requestedAmount);

    if (
        typeof availablePaymentAmount !== 'bigint' ||
        requested <= 0n ||
        requested > availablePaymentAmount ||
        requested > state.outstandingAmount
    ) {
        throw new BadRequestError(
            'Allocation exceeds available payment or installment balance.',
        );
    }

    const nextPaid = state.paidAmount + requested;

    return Object.freeze({
        allocatedAmount: formatDepositMoney(requested),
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

export function summarizeSaleInstallments(
    sale,
    installments,
) {
    if (
        !Array.isArray(installments) ||
        installments.length === 0 ||
        installments.length >
            INSTALLMENT_PAYMENT_LIMITS.maximumInstallments
    ) {
        throw new Error(
            'Invalid sale installment inventory.',
        );
    }

    let total = 0n;
    let paid = 0n;
    let settledCount = 0;

    const ids = new Set();

    for (const [index, row] of installments.entries()) {
        const state = assertInstallmentAccounting(row);

        if (
            ids.has(state.id) ||
            Number(row.installment_number) !== index + 1
        ) {
            throw new Error(
                'Invalid installment sequence.',
            );
        }

        ids.add(state.id);

        total += state.amount;
        paid += state.paidAmount;

        if (
            state.status ===
                INSTALLMENT_PAYMENT_STATUS.PAID
        ) {
            settledCount++;
        }
    }

    if (total !== moneyUnits(sale.total_amount)) {
        throw new Error(
            'Installment schedule does not match sale total.',
        );
    }

    return Object.freeze({
        currency: sale.currency,
        totalAmount: formatDepositMoney(total),
        paidAmount: formatDepositMoney(paid),
        outstandingAmount: formatDepositMoney(
            total - paid,
        ),
        installmentCount: installments.length,
        settledCount,
        fullyPaid: total === paid,
    });
}
