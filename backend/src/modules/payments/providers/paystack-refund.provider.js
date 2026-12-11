import {
    createProviderHttp,
    requireMinorAmount,
    requireProviderReference,
} from './provider-http.js';

function assertRefundReference(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]{8,64}$/.test(value)
    ) {
        throw new Error('Invalid provider refund reference.');
    }

    return value;
}

export function normalizeRefundEvidence(
    remote,
    expected,
) {
    if (
        !remote ||
        remote.domain !== 'test' ||
        remote.currency !== 'KES' ||
        remote.amount !== expected.amountMinor ||
        String(remote.transaction?.id ?? remote.transaction) !==
            String(expected.transactionId) ||
        String(remote.reference ?? '').toLowerCase() !==
            expected.refundReference.toLowerCase()
    ) {
        throw new Error('Provider refund evidence mismatch.');
    }

    const providerRefundId = String(remote.id ?? '');

    if (!/^[1-9]\d{0,19}$/.test(providerRefundId)) {
        throw new Error('Invalid provider refund identity.');
    }

    if (![
        'pending',
        'processing',
        'needs-attention',
        'failed',
        'processed',
    ].includes(remote.status)) {
        throw new Error('Unknown provider refund status.');
    }

    return Object.freeze({
        provider: 'paystack',
        mode: 'sandbox',
        providerRefundId,
        refundReference: expected.refundReference,
        transactionReference: expected.transactionReference,
        transactionId: String(expected.transactionId),
        amountMinor: expected.amountMinor,
        currency: 'KES',
        status: remote.status,
    });
}

export function createSandboxPaystackRefundProvider({
    secretKey,
    timeoutMs = 30000,
    fetchImpl,
}) {
    // Production keys are deliberately unsupported here.
    if (
        typeof secretKey !== 'string' ||
        !secretKey.startsWith('sk_test_')
    ) {
        throw new Error(
            'Sandbox Paystack credentials required.',
        );
    }

    const request = createProviderHttp({
        baseUrl: 'https://api.paystack.co',
        timeoutMs,
        fetchImpl,
    });

    const headers = {
        Authorization: `Bearer ${secretKey}`,
    };

    async function resolveTransaction(expected) {
        const reference = requireProviderReference(
            expected.transactionReference,
        );

        const response = await request(
            `/transaction/verify/${encodeURIComponent(reference)}`,
            { headers },
        );

        const transaction = response.data;

        if (
            response.status !== true ||
            !transaction ||
            transaction.reference !== reference ||
            transaction.domain !== 'test' ||
            transaction.currency !== 'KES' ||
            transaction.channel !== 'card' ||
            transaction.amount !== expected.originalAmountMinor ||
            !/^[1-9]\d{0,19}$/.test(
                String(transaction.id),
            )
        ) {
            throw new Error(
                'Original transaction verification failed.',
            );
        }

        return Object.freeze({
            ...expected,
            transactionId: String(transaction.id),
        });
    }

    async function submit(expected) {
        assertRefundReference(
            expected.refundReference,
        );

        requireMinorAmount(
            expected.amountMinor,
        );

        if (
            expected.amountMinor >
                expected.originalAmountMinor
        ) {
            throw new Error('Invalid refund capacity.');
        }

        const transaction = await resolveTransaction(
            expected,
        );

        // Acceptance is not proof of refund completion.
        // The POST response is never used to reverse accounts.
        await request('/refund', {
            method: 'POST',
            headers,
            body: {
                transaction:
                    transaction.transactionReference,
                amount:
                    transaction.amountMinor,
                currency: 'KES',
                reference:
                    transaction.refundReference,
            },
        });

        return Object.freeze({
            submitted: true,
        });
    }

    async function verify(expected) {
        assertRefundReference(
            expected.refundReference,
        );

        const transaction = await resolveTransaction(
            expected,
        );

        const parameters = new URLSearchParams({
            reference: transaction.refundReference,
        });

        const response = await request(
            `/refund?${parameters}`,
            { headers },
        );

        if (
            response.status !== true ||
            !Array.isArray(response.data)
        ) {
            throw new Error(
                'Refund lookup was not confirmed.',
            );
        }

        if (response.data.length === 0) {
            return null;
        }

        if (response.data.length !== 1) {
            throw new Error(
                'Ambiguous provider refund record.',
            );
        }

        // Fail closed if provider reference information
        // is absent or does not match the original request.
        return normalizeRefundEvidence(
            response.data[0],
            transaction,
        );
    }

    return Object.freeze({
        submit,
        verify,
    });
}