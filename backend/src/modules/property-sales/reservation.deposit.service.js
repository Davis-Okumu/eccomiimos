import {
    normalizeDatabaseId,
    moneyUnits,
} from './commercial.policy.js';

import {
    assertVerifiedDepositPayment,
    calculatePaymentAllocationBalance,
    assertDepositTerms,
    assertDepositSatisfied,
    formatDepositMoney,
} from './reservation.deposit.policy.js';

import {
    listReservationDepositPaymentIds,
    lockDepositPaymentById,
    lockPaymentAllocations,
    lockPaymentRefunds,
} from './reservation.deposit.repository.js';

/*
 * INTERNAL TRANSACTION CONTRACT
 *
 * Caller must hold:
 * 1. Property lock.
 * 2. Reservation lock.
 * 3. Immutable reservation terms lock.
 *
 * Payment mutations must serialize through payment locks.
 * Allocation creation and reversal must additionally
 * respect the reservation lock.
 *
 * Do not expose this service directly through HTTP.
 */

export async function inspectReservationDeposit(
    { reservation, terms },
    connection,
) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }

    assertDepositTerms(reservation, terms);

    const reservationId =
        normalizeDatabaseId(reservation.id);

    const candidates =
        await listReservationDepositPaymentIds(
            reservationId,
            connection,
        );

    const paymentIds = [...new Set(
        candidates.map(candidate =>
            normalizeDatabaseId(candidate.payment_id),
        ),
    )].sort((left, right) => {
        const a = BigInt(left);
        const b = BigInt(right);

        return a < b ? -1 : a > b ? 1 : 0;
    });

    let verifiedAllocatedAmount = 0n;
    let allocationCount = 0;

    for (const paymentId of paymentIds) {
        const payment =
            await lockDepositPaymentById(
                paymentId,
                connection,
            );

        if (!payment) {
            throw new Error(
                'Reservation payment evidence missing.',
            );
        }

        const allocations =
            await lockPaymentAllocations(
                paymentId,
                connection,
            );

        const refunds =
            await lockPaymentRefunds(
                paymentId,
                connection,
            );

        assertVerifiedDepositPayment(
            payment,
            reservation,
            refunds,
        );

        calculatePaymentAllocationBalance(
            payment,
            allocations,
        );

        let matched = false;

        for (const allocation of allocations) {
            if (
                allocation.reversed_at === null &&
                allocation.reservation_id != null &&
                normalizeDatabaseId(
                    allocation.reservation_id,
                ) === reservationId
            ) {
                matched = true;
                allocationCount++;

                verifiedAllocatedAmount += moneyUnits(
                    allocation.allocated_amount,
                );
            }
        }

        if (!matched) {
            throw new Error(
                'Reservation allocation changed during inspection.',
            );
        }
    }

    const requiredAmount =
        moneyUnits(terms.required_deposit);

    const outstandingAmount =
        requiredAmount > verifiedAllocatedAmount
            ? requiredAmount - verifiedAllocatedAmount
            : 0n;

    const excessAmount =
        verifiedAllocatedAmount > requiredAmount
            ? verifiedAllocatedAmount - requiredAmount
            : 0n;

    return Object.freeze({
        requiredAmount,
        verifiedAllocatedAmount,
        outstandingAmount,
        excessAmount,
        paymentCount: paymentIds.length,
        allocationCount,
        satisfied:
            verifiedAllocatedAmount === requiredAmount,
    });
}

export async function assertReservationDepositSatisfied(
    input,
    connection,
) {
    const evidence =
        await inspectReservationDeposit(
            input,
            connection,
        );

    return assertDepositSatisfied(
        input.terms.required_deposit,
        evidence.verifiedAllocatedAmount,
    );
}

export async function assertReservationDepositReleaseAllowed(
    input,
    connection,
) {
    const evidence =
        await inspectReservationDeposit(
            input,
            connection,
        );

    return (
        evidence.verifiedAllocatedAmount === 0n &&
        evidence.paymentCount === 0 &&
        evidence.allocationCount === 0
    );
}

export async function getReservationDepositSummary(
    input,
    connection,
) {
    const evidence =
        await inspectReservationDeposit(
            input,
            connection,
        );

    return Object.freeze({
        currency: input.terms.currency,

        requiredAmount: formatDepositMoney(
            evidence.requiredAmount,
        ),

        verifiedAllocatedAmount: formatDepositMoney(
            evidence.verifiedAllocatedAmount,
        ),

        outstandingAmount: formatDepositMoney(
            evidence.outstandingAmount,
        ),

        excessAmount: formatDepositMoney(
            evidence.excessAmount,
        ),

        paymentCount: evidence.paymentCount,
        allocationCount: evidence.allocationCount,
        satisfied: evidence.satisfied,
    });
}

export const RESERVATION_DEPOSIT_SERVICE_CAPABILITIES =
    Object.freeze({
        transactionalEvidenceInspection: true,
        deterministicPaymentLockOrdering: true,
        exactDecimalAccounting: true,
        depositSatisfaction: true,
        allocationReleaseGuard: true,
        serializableDepositSummary: true,
        allocationCreation: false,
        paymentCollection: false,
        reservationConfirmation: false,
        activationReady: false,
    });
