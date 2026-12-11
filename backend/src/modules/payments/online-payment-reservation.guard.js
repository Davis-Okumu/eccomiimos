import {
    getReservedInvoiceAmount,
} from './online-payment-intent.repository.js';

import {
    toScaled,
    invalid,
} from '../invoices/finance.shared.js';

export async function assertManualPaymentCapacity({
    invoice,
    amount,
    executor,
}) {
    // Caller must hold the invoice row lock.

    if (!invoice?.id || !executor) {
        throw new Error(
            'Locked invoice transaction required.',
        );
    }

    const total = toScaled(invoice.totalAmount);
    const paid = toScaled(invoice.paidAmount);
    const requested = toScaled(amount);

    const reservedMinor =
        await getReservedInvoiceAmount(
            invoice.id,
            executor,
        );

    // Existing finance values use four decimal places.
    // Online payment reservations use two decimal places.
    // Convert minor units without floating-point arithmetic.

    const reserved = BigInt(reservedMinor) * 100n;

    if (
        requested <= 0n ||
        paid > total ||
        requested > total - paid - reserved
    ) {
        invalid('amount');
    }

    return true;
}