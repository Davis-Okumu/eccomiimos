export const ONLINE_PAYMENT_METHODS = Object.freeze([
    'mpesa',
    'card',
]);

export const ONLINE_PAYMENT_STATES = Object.freeze({
    CREATED: 'created',
    INITIATING: 'initiating',
    PENDING: 'pending',
    UNCERTAIN: 'uncertain',
    VERIFIED: 'verified',
    REVIEW_REQUIRED: 'review_required',
    FAILED: 'failed',
});

const transitions = Object.freeze({
    created: ['initiating', 'failed'],
    initiating: ['pending', 'uncertain', 'review_required'],
    pending: ['verified', 'uncertain', 'review_required', 'failed'],
    uncertain: ['pending', 'verified', 'review_required', 'failed'],
    review_required: ['verified', 'failed'],
    verified: [],
    failed: [],
});

export function assertPaymentTransition(from, to) {
    if (!transitions[from]?.includes(to)) {
        throw new Error('Invalid online payment transition.');
    }
}

export function assertOnlinePaymentMethod(method) {
    if (!ONLINE_PAYMENT_METHODS.includes(method)) {
        throw new Error('Unsupported online payment method.');
    }

    return method;
}

export function decimalToMinor(value) {
    const text = String(value);

    if (!/^\d{1,13}(?:\.\d{1,4})?$/.test(text)) {
        throw new Error('Invalid monetary amount.');
    }

    const [whole, fraction = ''] = text.split('.');
    const scaled = fraction.padEnd(4, '0');

    if (scaled.slice(2) !== '00') {
        throw new Error('Amount exceeds currency precision.');
    }

    const minor =
        BigInt(whole) * 100n +
        BigInt(scaled.slice(0, 2));

    if (
        minor <= 0n ||
        minor > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        throw new Error('Payment amount outside supported range.');
    }

    return Number(minor);
}

export function minorToDecimal(value) {
    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error('Invalid minor-unit amount.');
    }

    const amount = BigInt(value);

    return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}

export function assertPaymentAmount({
    method,
    amountMinor,
    outstandingMinor,
    minimumMinor = 100,
    maximumMinor,
}) {
    assertOnlinePaymentMethod(method);

    if (
        !Number.isSafeInteger(amountMinor) ||
        !Number.isSafeInteger(outstandingMinor) ||
        !Number.isSafeInteger(minimumMinor) ||
        !Number.isSafeInteger(maximumMinor) ||
        minimumMinor <= 0 ||
        maximumMinor < minimumMinor ||
        amountMinor < minimumMinor ||
        amountMinor > maximumMinor ||
        amountMinor > outstandingMinor
    ) {
        throw new Error('Payment amount is not eligible.');
    }

    if (method === 'mpesa' && amountMinor % 100 !== 0) {
        throw new Error('M-Pesa requires whole-shilling amounts.');
    }

    return amountMinor;
}

export function assertPaymentOwnership(payment, clientId) {
    if (
        !payment ||
        clientId === null ||
        clientId === undefined ||
        String(payment.clientId) !== String(clientId)
    ) {
        throw new Error('Payment not found.');
    }

    return payment;
}
