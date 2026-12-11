import {
    getReservedInvoiceAmount,
} from './online-payment-intent.repository.js';

import {
    storedAmountToMinor,
} from './online-payment-settlement.policy.js';

export async function assertManualPaymentCapacity({
    invoice,
    amount,
    executor,
}) {
    // The caller must already hold the invoice row lock
    // and must use the same database transaction.

    if (!invoice?.id || !executor) {
        throw new Error(
            'Locked invoice transaction required.',
        );
    }

    const total = storedAmountToMinor(
        invoice.totalAmount,
    );

    const paid = storedAmountToMinor(
        invoice.paidAmount,
    );

    const requested = storedAmountToMinor(amount);

    const reserved = await getReservedInvoiceAmount(
        invoice.id,
        executor,
    );

    if (
        requested <= 0 ||
        paid > total ||
        requested > total - paid - reserved
    ) {
        throw new Error(
            'Outstanding balance is reserved by online payments.',
        );
    }

    return true;
}
