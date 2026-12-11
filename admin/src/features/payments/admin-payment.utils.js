export const paymentStates = Object.freeze([
    'created',
    'initiating',
    'pending',
    'uncertain',
    'verified',
    'review_required',
    'failed',
]);

export const paymentMethods = Object.freeze([
    { code: 'mpesa', name: 'M-Pesa', provider: 'Safaricom' },
    { code: 'card', name: 'Card payments', provider: 'Paystack' },
]);

export const stateLabels = Object.freeze({
    created: 'Created',
    initiating: 'Initiating',
    pending: 'Pending',
    uncertain: 'Uncertain',
    verified: 'Verified',
    review_required: 'Review required',
    failed: 'Failed',
});

export function formatMinor(value) {
    if (!Number.isSafeInteger(value) || value < 0) {
        return 'Unavailable';
    }

    return new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency: 'KES',
        minimumFractionDigits: 2,
    }).format(value / 100);
}

export function formatPaymentDate(value) {
    if (!value) return 'Unavailable';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Unavailable';
    }

    return new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Nairobi',
    }).format(date);
}

export function paymentSummary(records) {
    const result = {
        count: 0,
        verifiedMinor: 0,
        pending: 0,
        review: 0,
        failed: 0,
        verified: 0,
    };

    for (const record of records) {
        result.count += 1;

        if (record.status === 'verified') {
            if (
                !Number.isSafeInteger(record.amountMinor) ||
                record.amountMinor <= 0
            ) {
                throw new Error('Invalid verified payment amount.');
            }

            const next = result.verifiedMinor + record.amountMinor;

            if (!Number.isSafeInteger(next)) {
                throw new Error('Payment total exceeds supported range.');
            }

            result.verifiedMinor = next;
            result.verified += 1;
        }

        if (['created', 'initiating', 'pending'].includes(record.status)) {
            result.pending += 1;
        }

        if (['uncertain', 'review_required'].includes(record.status)) {
            result.review += 1;
        }

        if (record.status === 'failed') {
            result.failed += 1;
        }
    }

    return result;
}

export function filterPayments(records, filters = {}) {
    const search = String(filters.search || '').trim().toLowerCase();

    return records.filter(record => {
        if (filters.method && record.method !== filters.method) {
            return false;
        }

        if (filters.status && record.status !== filters.status) {
            return false;
        }

        if (filters.reviewOnly && ![
            'uncertain',
            'review_required',
        ].includes(record.status)) {
            return false;
        }

        if (!search) return true;

        return [
            record.reference,
            record.invoice,
            record.customer,
            record.providerReference,
            record.publicId,
        ].some(value =>
            String(value || '').toLowerCase().includes(search)
        );
    });
}

export function normalizeReadiness(value) {
    const input = value && typeof value === 'object' ? value : {};

    const methods = Array.isArray(input.methods) ? input.methods : [];

    return {
        enabled: input.enabled === true,
        mode: ['sandbox', 'production'].includes(input.mode)
            ? input.mode
            : 'unknown',

        persistenceConnected: input.capabilities?.persistenceConnected === true,
        settlementConnected: input.capabilities?.settlementConnected === true,
        webhookRoutesConnected: input.capabilities?.webhookRoutesConnected === true,
        reconciliationConnected: input.capabilities?.reconciliationConnected === true,
        refundsConnected: input.capabilities?.refundsConnected === true,

        methods: paymentMethods.map(method => {
            const source = methods.find(item => item?.code === method.code);

            return {
                ...method,
                configured: source?.configured === true,
                available: input.available === true && input.enabled === true &&
                    source?.configured === true &&
                    source?.available === true,
            };
        }),
    };
}