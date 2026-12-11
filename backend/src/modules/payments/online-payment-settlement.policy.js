import {
    decimalToMinor,
    minorToDecimal,
} from './online-payment.policy.js';

export function storedAmountToMinor(value) {
    const text = String(value);

    if (/^0+(?:\.0{1,4})?$/.test(text)) {
        return 0;
    }

    return decimalToMinor(text);
}

export function formatStoredMinor(value) {
    if (value === 0) {
        return '0.00';
    }

    return minorToDecimal(value);
}

export function calculateOnlineSettlement({
    intent,
    invoice,
    payment,
    evidence,
}) {
    if (
        !intent ||
        !invoice ||
        !payment ||
        !evidence
    ) {
        throw new Error('Settlement dependencies missing.');
    }

    if (
        !['card', 'mpesa'].includes(intent.method) ||
        (intent.method === 'mpesa' && evidence.method !== 'mpesa') ||
        intent.provider !== 'paystack' ||
        evidence.verified !== true ||
        evidence.provider !== 'paystack'
    ) {
        throw new Error('Authoritative settlement evidence required.');
    }

    if (![
        'pending',
        'uncertain',
        'review_required',
    ].includes(intent.status)) {
        throw new Error('Payment intent cannot be settled.');
    }

    if (
        String(intent.invoiceId) !== String(invoice.id) ||
        String(intent.paymentId) !== String(payment.id) ||
        String(intent.clientId) !== String(invoice.clientId) ||
        String(intent.clientId) !== String(payment.clientId)
    ) {
        throw new Error('Financial relationship mismatch.');
    }

    if (invoice.propertySaleId !== null) {
        throw new Error(
            'Property sale settlement requires its dedicated service.',
        );
    }

    if (![
        'issued',
        'partially_paid',
        'overdue',
    ].includes(invoice.status)) {
        throw new Error('Invoice is not eligible for settlement.');
    }

    if (payment.status !== 'pending') {
        throw new Error('Financial payment is not pending.');
    }

    const reference =
        intent.providerReference || payment.reference;

    if (
        !reference ||
        evidence.providerReference !== reference ||
        evidence.amountMinor !== intent.amountMinor ||
        evidence.currency !== intent.currency ||
        invoice.currency !== intent.currency ||
        payment.currency !== intent.currency ||
        intent.currency !== 'KES'
    ) {
        throw new Error('Verified financial attributes mismatch.');
    }

    if (
        storedAmountToMinor(payment.amount) !==
        intent.amountMinor
    ) {
        throw new Error('Stored payment amount mismatch.');
    }

    const total = storedAmountToMinor(invoice.totalAmount);
    const paid = storedAmountToMinor(invoice.paidAmount);
    const amount = intent.amountMinor;

    if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        paid > total ||
        amount > total - paid
    ) {
        throw new Error('Settlement exceeds invoice balance.');
    }

    const nextPaid = paid + amount;
    const outstanding = total - nextPaid;

    return Object.freeze({
        amountMinor: amount,
        amount: formatStoredMinor(amount),
        paidAmount: formatStoredMinor(nextPaid),
        outstandingAmount: formatStoredMinor(outstanding),
        previousStatus: invoice.status,
        nextStatus: outstanding === 0
            ? 'paid'
            : 'partially_paid',
        providerReference: reference,
        currency: intent.currency,
    });
}
