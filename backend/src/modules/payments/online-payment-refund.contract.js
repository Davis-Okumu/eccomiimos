import assert from 'node:assert/strict';

import {
    REFUND_EXECUTION_ENABLED,
    createRefundReference,
    assertRefundAmount,
    assertRefundDecision,
    assertRefundExecutionEnabled,
} from './online-payment-refund.policy.js';

const base = {
    originalAmount: '1000.0000',
    requestedAmountMinor: 100000,
};

assert.deepEqual(
    assertRefundAmount(base),
    {
        amount: '1000.00',
        amountMinor: 100000,
        fullRefund: true,
    },
);

console.log('FULL_REFUND_AMOUNT_VERIFIED=true');

assert.deepEqual(
    assertRefundAmount({
        ...base,
        requestedAmountMinor: 25000,
    }),
    {
        amount: '250.00',
        amountMinor: 25000,
        fullRefund: false,
    },
);

console.log('PARTIAL_REFUND_AMOUNT_VERIFIED=true');

for (const amount of [
    0,
    -1,
    100001,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
]) {
    assert.throws(() => assertRefundAmount({
        ...base,
        requestedAmountMinor: amount,
    }));
}

console.log('INVALID_REFUND_AMOUNTS_REJECTED=true');

assert.throws(() => assertRefundAmount({
    ...base,
    requestedAmountMinor: 70000,
    refunds: [{
        amount: '400.0000',
        status: 'approved',
    }],
}));

console.log('EXCESSIVE_AGGREGATE_REFUND_BLOCKED=true');

for (const status of [
    'requested',
    'under_review',
    'approved',
    'processing',
    'completed',
    'failed',
    'uncertain',
]) {
    assert.throws(() => assertRefundAmount({
        ...base,
        requestedAmountMinor: 100000,
        refunds: [{
            amount: '1.0000',
            status,
        }],
    }));
}

console.log('UNRESOLVED_REFUND_RESERVATIONS_PRESERVED=true');

for (const status of [
    'rejected',
    'cancelled',
]) {
    assert.equal(
        assertRefundAmount({
            ...base,
            refunds: [{
                amount: '1000.0000',
                status,
            }],
        }).amountMinor,
        100000,
    );
}

console.log('REJECTED_REFUND_CAPACITY_RELEASED=true');

const paymentId =
    '12345678-1234-4234-8234-123456789abc';

const key = 'offline-refund-idempotency-key';

const reference = createRefundReference(
    paymentId,
    key,
);

assert.match(
    reference,
    /^RF-[a-f0-9]{48}$/,
);

assert.equal(
    reference,
    createRefundReference(paymentId, key),
);

assert.notEqual(
    reference,
    createRefundReference(
        paymentId,
        `${key}-different`,
    ),
);

console.log('STABLE_REFUND_REFERENCE_VERIFIED=true');

assert.equal(
    assertRefundDecision({
        requestedBy: 11,
        decidingAdministrator: 12,
        currentStatus: 'requested',
        decision: 'approved',
    }),
    'approved',
);

assert.throws(() => assertRefundDecision({
    requestedBy: 11,
    decidingAdministrator: '11',
    currentStatus: 'requested',
    decision: 'approved',
}));

assert.throws(() => assertRefundDecision({
    requestedBy: 11,
    decidingAdministrator: 12,
    currentStatus: 'completed',
    decision: 'approved',
}));

console.log('INDEPENDENT_APPROVAL_VERIFIED=true');
console.log('INVALID_REFUND_TRANSITIONS_REJECTED=true');

assert.equal(
    REFUND_EXECUTION_ENABLED,
    false,
);

assert.throws(
    assertRefundExecutionEnabled,
);

console.log('EXTERNAL_REFUND_EXECUTION_LOCKED=true');
console.log('OFFLINE_REFUND_CONTRACTS_VERIFIED=true');