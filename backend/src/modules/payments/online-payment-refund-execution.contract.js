import assert from 'node:assert/strict';

import {
    calculateRefundAccounting,
} from './online-payment-refund-accounting.policy.js';

import {
    normalizeRefundEvidence,
    createSandboxPaystackRefundProvider,
} from './providers/paystack-refund.provider.js';

import {
    isRefundExecutionReady,
} from './online-payment-refund-execution.service.js';

const base = {
    paymentAmount: '1000.0000',
    invoiceTotal: '1000.0000',
    invoicePaid: '1000.0000',
    activeAllocationAmount: '1000.0000',
    completedRefundAmounts: [],
    refundAmount: '250.0000',
    invoiceStatus: 'paid',
};

const partial = calculateRefundAccounting(base);

assert.equal(partial.paidAmount, '750.0000');
assert.equal(
    partial.remainingAllocation,
    '750.0000',
);
assert.equal(
    partial.paymentStatus,
    'partially_refunded',
);
assert.equal(
    partial.invoiceStatus,
    'partially_paid',
);

console.log('PARTIAL_REFUND_ACCOUNTING_VERIFIED=true');

const full = calculateRefundAccounting({
    ...base,
    refundAmount: '1000.0000',
});

assert.equal(full.paidAmount, '0.0000');
assert.equal(full.hasRemainingAllocation, false);
assert.equal(full.paymentStatus, 'refunded');
assert.equal(full.invoiceStatus, 'issued');

console.log('FULL_REFUND_ACCOUNTING_VERIFIED=true');

const second = calculateRefundAccounting({
    ...base,
    invoicePaid: '750.0000',
    activeAllocationAmount: '750.0000',
    completedRefundAmounts: ['250.0000'],
    refundAmount: '750.0000',
    invoiceStatus: 'partially_paid',
});

assert.equal(second.fullRefund, true);
assert.equal(second.paidAmount, '0.0000');

console.log('CUMULATIVE_REFUND_ACCOUNTING_VERIFIED=true');

const otherPayment = calculateRefundAccounting({
    ...base,
    invoiceTotal: '2000.0000',
    invoicePaid: '1500.0000',
    refundAmount: '1000.0000',
    invoiceStatus: 'partially_paid',
});

assert.equal(
    otherPayment.paidAmount,
    '500.0000',
);

console.log('UNRELATED_PAYMENTS_PRESERVED=true');

for (const invalid of [
    { refundAmount: '1000.0100' },
    { refundAmount: '0.0000' },
    { refundAmount: '0.0001' },
    { refundAmount: '-10.0000' },
    { invoicePaid: '100.0000' },
    { activeAllocationAmount: '900.0000' },
    { completedRefundAmounts: ['200.0000'] },
    { invoiceStatus: 'void' },
]) {
    assert.throws(() =>
        calculateRefundAccounting({
            ...base,
            ...invalid,
        }),
    );
}

console.log('INVALID_ACCOUNTING_RELATIONSHIPS_BLOCKED=true');

const expected = {
    transactionId: '12345',
    transactionReference: 'offline-transaction',
    refundReference: 'RF-offline-contract',
    amountMinor: 25000,
    originalAmountMinor: 100000,
};

const remote = {
    id: 98765,
    transaction: 12345,
    reference: expected.refundReference,
    domain: 'test',
    currency: 'KES',
    amount: 25000,
    status: 'processed',
};

const evidence = normalizeRefundEvidence(
    remote,
    expected,
);

assert.equal(
    evidence.providerRefundId,
    '98765',
);

for (const changed of [
    { amount: 26000 },
    { currency: 'USD' },
    { domain: 'live' },
    { transaction: 99999 },
    { reference: 'incorrect-reference' },
    { reference: undefined },
    { status: 'unknown' },
]) {
    assert.throws(() =>
        normalizeRefundEvidence(
            { ...remote, ...changed },
            expected,
        ),
    );
}

console.log('PROVIDER_REFUND_EVIDENCE_MATCHING_VERIFIED=true');

assert.throws(() =>
    createSandboxPaystackRefundProvider({
        secretKey: 'sk_live_offline_rejected',
    }),
);

console.log('PRODUCTION_REFUND_CREDENTIALS_REJECTED=true');

let requests = 0;

const provider = createSandboxPaystackRefundProvider({
    secretKey: 'sk_test_offline_contract',

    async fetchImpl(url, options) {
        requests++;

        assert.equal(url.origin, 'https://api.paystack.co');

        assert.equal(
            options.headers.Authorization,
            'Bearer sk_test_offline_contract',
        );

        if (
            url.pathname.startsWith(
                '/transaction/verify/',
            )
        ) {
            return {
                ok: true,
                async json() {
                    return {
                        status: true,
                        data: {
                            id: 12345,
                            reference:
                                expected.transactionReference,
                            domain: 'test',
                            currency: 'KES',
                            channel: 'card',
                            amount: 100000,
                        },
                    };
                },
            };
        }

        assert.equal(url.pathname, '/refund');

        if (options.method === 'POST') {
            const body = JSON.parse(options.body);

            assert.equal(
                body.reference,
                expected.refundReference,
            );

            assert.equal(body.amount, 25000);

            return {
                ok: true,
                async json() {
                    return {
                        status: true,
                    };
                },
            };
        }

        assert.equal(
            url.searchParams.get('reference'),
            expected.refundReference,
        );

        return {
            ok: true,
            async json() {
                return {
                    status: true,
                    data: [remote],
                };
            },
        };
    },
});

assert.equal(
    (await provider.submit(expected)).submitted,
    true,
);

assert.equal(
    (await provider.verify(expected)).status,
    'processed',
);

assert.equal(requests, 4);

console.log('MOCK_PROVIDER_REFUND_CONTRACT_VERIFIED=true');

assert.equal(
    isRefundExecutionReady(),
    false,
);

console.log('REFUND_ACTIVATION_LOCK_VERIFIED=true');
console.log('OFFLINE_REFUND_EXECUTION_CONTRACTS_VERIFIED=true');