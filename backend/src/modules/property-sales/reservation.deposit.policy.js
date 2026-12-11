import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    PAYMENT_STATUS,
    REFUND_STATUS,
} from '../../constants/payment.constants.js';

import {
    normalizeDatabaseId,
    moneyUnits,
} from './commercial.policy.js';

const TERMINAL_UNSUCCESSFUL_REFUNDS = Object.freeze([
    REFUND_STATUS.REJECTED,
    REFUND_STATUS.FAILED,
    REFUND_STATUS.CANCELLED,
]);

export function assertVerifiedDepositPayment(
    payment,
    reservation,
    refunds,
) {
    if (
        !payment ||
        !reservation ||
        !Array.isArray(refunds) ||
        payment.status !== PAYMENT_STATUS.COMPLETED ||
        payment.paid_at == null ||
        payment.verified_at == null ||
        payment.failed_at != null ||
        normalizeDatabaseId(payment.client_id) !==
            normalizeDatabaseId(reservation.client_id) ||
        payment.currency !== reservation.currency ||
        moneyUnits(payment.amount) <= 0n
    ) {
        throw new BadRequestError(
            'Verified reservation payment required.',
        );
    }

    const paymentId = normalizeDatabaseId(payment.id);

    for (const refund of refunds) {
        if (
            normalizeDatabaseId(refund.payment_id) !==
                paymentId ||
            moneyUnits(refund.amount) <= 0n ||
            !TERMINAL_UNSUCCESSFUL_REFUNDS.includes(
                refund.status,
            ) ||
            refund.completed_at != null
        ) {
            throw new BadRequestError(
                'Payment has unresolved refund activity.',
            );
        }
    }

    return true;
}

export function calculatePaymentAllocationBalance(
    payment,
    allocations,
) {
    if (!payment || !Array.isArray(allocations)) {
        throw new TypeError(
            'Payment and allocation records required.',
        );
    }

    const paymentId = normalizeDatabaseId(payment.id);
    const total = moneyUnits(payment.amount);

    if (total <= 0n) {
        throw new Error('Invalid payment amount.');
    }

    let allocated = 0n;
    const seen = new Set();

    for (const allocation of allocations) {
        const allocationId =
            normalizeDatabaseId(allocation.id);

        if (seen.has(allocationId)) {
            throw new Error(
                'Duplicate allocation evidence.',
            );
        }

        seen.add(allocationId);

        if (
            normalizeDatabaseId(allocation.payment_id) !==
                paymentId
        ) {
            throw new Error(
                'Allocation ownership mismatch.',
            );
        }

        const targets = [
            allocation.invoice_id,
            allocation.invoice_installment_id,
            allocation.sale_installment_id,
            allocation.reservation_id,
        ].filter(value => value != null);

        if (targets.length !== 1) {
            throw new Error(
                'Invalid payment allocation target.',
            );
        }

        normalizeDatabaseId(targets[0]);

        const amount = moneyUnits(
            allocation.allocated_amount,
        );

        if (amount <= 0n) {
            throw new Error(
                'Invalid payment allocation amount.',
            );
        }

        if (allocation.reversed_at === null) {
            allocated += amount;
        }
    }

    if (allocated > total) {
        throw new Error(
            'Payment allocation balance is inconsistent.',
        );
    }

    return Object.freeze({
        total,
        allocated,
        available: total - allocated,
    });
}

export function assertDepositTerms(
    reservation,
    terms,
) {
    if (
        !reservation ||
        !terms ||
        normalizeDatabaseId(terms.reservation_id) !==
            normalizeDatabaseId(reservation.id) ||
        normalizeDatabaseId(terms.offer_id) !==
            normalizeDatabaseId(reservation.offer_id) ||
        terms.currency !== reservation.currency
    ) {
        throw new BadRequestError(
            'Reservation deposit terms are inconsistent.',
        );
    }

    const required = moneyUnits(terms.required_deposit);
    const agreed = moneyUnits(terms.agreed_amount);

    if (
        agreed <= 0n ||
        required < 0n ||
        required > agreed ||
        required !== moneyUnits(reservation.deposit_amount)
    ) {
        throw new BadRequestError(
            'Reservation deposit amounts are inconsistent.',
        );
    }

    return true;
}

export function assertDepositSatisfied(
    requiredAmount,
    verifiedAllocatedAmount,
) {
    const required = moneyUnits(requiredAmount);

    if (
        required < 0n ||
        typeof verifiedAllocatedAmount !== 'bigint' ||
        verifiedAllocatedAmount !== required
    ) {
        throw new BadRequestError(
            'Reservation deposit has not been reconciled.',
        );
    }

    return true;
}

export function formatDepositMoney(units) {
    if (
        typeof units !== 'bigint' ||
        units < 0n
    ) {
        throw new TypeError(
            'Non-negative monetary units required.',
        );
    }

    const whole = units / 10000n;

    const fraction = String(
        units % 10000n,
    ).padStart(4, '0');

    return `${whole}.${fraction}`;
}

export const RESERVATION_DEPOSIT_CAPABILITIES =
    Object.freeze({
        allocationEvidence: true,
        exactDecimalAccounting: true,
        duplicateEvidenceProtection: true,
        refundActivityProtection: true,
        paymentVerification: false,
        allocationMutation: false,
        confirmationEnabled: false,
        activationReady: false,
    });
