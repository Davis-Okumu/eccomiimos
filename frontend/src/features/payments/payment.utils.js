export function formatMoney(minor) {
    if (
        !Number.isSafeInteger(minor) ||
        minor < 0
    ) {
        return 'Unavailable';
    }

    return new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency: 'KES',
        minimumFractionDigits: 2,
    }).format(minor / 100);
}

export function parseAmount(value) {
    const text = String(value ?? '').trim();

    if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [whole, fraction = ''] = text.split('.');

    const minor =
        BigInt(whole) * 100n +
        BigInt(fraction.padEnd(2, '0'));

    if (
        minor <= 0n ||
        minor > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        return null;
    }

    return Number(minor);
}

export function amountInput(minor) {
    if (
        !Number.isSafeInteger(minor) ||
        minor < 0
    ) {
        return '';
    }

    const amount = BigInt(minor);

    return (
        String(amount / 100n) +
        '.' +
        String(amount % 100n).padStart(2, '0')
    );
}

export function validateAmount(value, outstandingMinor) {
    const minor = parseAmount(value);

    if (minor === null) {
        return 'Enter a valid positive payment amount.';
    }

    if (
        !Number.isSafeInteger(outstandingMinor) ||
        outstandingMinor <= 0
    ) {
        return 'This invoice is not available for payment.';
    }

    if (minor > outstandingMinor) {
        return 'Amount exceeds the outstanding balance.';
    }

    return '';
}

export function trustedCheckoutUrl(value) {
    try {
        const url = new URL(value);

        if (
            url.protocol !== 'https:' ||
            url.hostname !== 'checkout.paystack.com' ||
            url.username ||
            url.password ||
            url.port
        ) {
            return null;
        }

        return url.href;
    } catch {
        return null;
    }
}

export const paymentStatusLabels = Object.freeze({
    created: 'Created',
    initiating: 'Initiating',
    pending: 'Awaiting confirmation',
    uncertain: 'Confirmation pending',
    review_required: 'Under review',
    verified: 'Verified',
    completed: 'Completed',
    failed: 'Failed',
});