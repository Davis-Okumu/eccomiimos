function scaled(value) {
    const text = String(value);

    if (!/^\d{1,15}(?:\.\d{1,4})?$/.test(text)) {
        throw new Error('Invalid stored financial amount.');
    }

    const [whole, fraction = ''] = text.split('.');

    return (
        BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'))
    );
}

function format(value) {
    if (
        value < 0n ||
        value > 9999999999999999999n
    ) {
        throw new Error('Financial amount out of range.');
    }

    return (
        `${value / 10000n}.` +
        String(value % 10000n).padStart(4, '0')
    );
}

export function calculateRefundAccounting({
    paymentAmount,
    invoiceTotal,
    invoicePaid,
    activeAllocationAmount,
    completedRefundAmounts,
    refundAmount,
    invoiceStatus,
}) {
    if (![
        'paid',
        'partially_paid',
        'overdue',
        'issued',
    ].includes(invoiceStatus)) {
        throw new Error('Invoice cannot be reversed.');
    }

    const original = scaled(paymentAmount);
    const total = scaled(invoiceTotal);
    const paid = scaled(invoicePaid);
    const allocated = scaled(activeAllocationAmount);
    const refund = scaled(refundAmount);

    const previouslyRefunded =
        completedRefundAmounts.reduce(
            (sum, amount) => sum + scaled(amount),
            0n,
        );

    if (
        original <= 0n ||
        refund <= 0n ||
        refund % 100n !== 0n ||
        paid > total ||
        previouslyRefunded > original ||
        allocated !== original - previouslyRefunded ||
        allocated > paid ||
        refund > allocated
    ) {
        throw new Error(
            'Refund accounting relationship mismatch.',
        );
    }

    const nextPaid = paid - refund;
    const remainingAllocation = allocated - refund;
    const totalRefunded = previouslyRefunded + refund;

    return Object.freeze({
        paidAmount: format(nextPaid),
        remainingAllocation:
            format(remainingAllocation),

        hasRemainingAllocation:
            remainingAllocation > 0n,

        fullRefund:
            totalRefunded === original,

        paymentStatus:
            totalRefunded === original
                ? 'refunded'
                : 'partially_refunded',

        invoiceStatus:
            nextPaid === 0n
                ? 'issued'
                : 'partially_paid',
    });
}