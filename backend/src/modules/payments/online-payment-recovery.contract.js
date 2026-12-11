import assert from 'node:assert/strict';

import {
    resolveStoredPaymentProvider,
    assertStoredInitiationProvider,
    resolveStoredProviderReference,
} from './online-payment-recovery.policy.js';

import {
    findOnlinePaymentByProviderReference,
} from './online-payment-intent.repository.js';

import {
    createOnlinePaymentConfig,
} from './online-payment.config.js';

let verificationCalls = 0;
let initiationCalls = 0;

const paystack = {
    id: 'paystack',

    async initiate() {
        initiationCalls++;
        throw new Error('Unexpected initiation.');
    },

    async verify(reference) {
        verificationCalls++;

        return {
            provider: 'paystack',
            providerReference: reference,
            status: 'unresolved',
        };
    },
};

const daraja = {
    id: 'mpesa',

    async verify() {
        throw new Error('Incorrect provider.');
    },
};

const registry = {
    enabled: true,
    mode: 'sandbox',

    get(method) {
        return method === 'mpesa'
            ? daraja
            : paystack;
    },

    getPaystack() {
        return paystack;
    },
};

const payment = {
    publicId: 'offline-payment',
    method: 'mpesa',
    provider: 'paystack',
    mode: 'sandbox',
    status: 'uncertain',
    providerReference: null,
    reference: 'merchant-offline-001',
    amountMinor: 500000,
    currency: 'KES',
    callbackEvidence: null,
};

const adapter = resolveStoredPaymentProvider(
    registry,
    payment,
);

assert.equal(adapter.id, 'paystack');
assert.equal(adapter.initiate, undefined);

const reference = resolveStoredProviderReference(payment);

assert.equal(reference, payment.reference);

await adapter.verify(reference);

assert.equal(verificationCalls, 1);
assert.equal(initiationCalls, 0);

assert.throws(() =>
    resolveStoredPaymentProvider(registry, {
        ...payment,
        mode: 'production',
    }),
);

assert.throws(() =>
    resolveStoredPaymentProvider(registry, {
        ...payment,
        method: 'card',
        provider: 'mpesa',
    }),
);

assert.throws(() =>
    resolveStoredPaymentProvider(registry, {
        ...payment,
        method: 'constructor',
    }),
);

assert.throws(() =>
    resolveStoredPaymentProvider({
        ...registry,
        enabled: false,
    }, payment),
);

assert.throws(() =>
    assertStoredInitiationProvider(
        payment,
        daraja,
        'sandbox',
    ),
);

assert.throws(() =>
    assertStoredInitiationProvider(
        payment,
        paystack,
        'production',
    ),
);

assert.equal(
    resolveStoredProviderReference({
        ...payment,
        provider: 'mpesa',
    }),
    null,
);

console.log('STORED_PROVIDER_RECOVERY_VERIFIED=true');
console.log('CROSS_PROVIDER_INITIATION_BLOCKED=true');
console.log('CROSS_ENVIRONMENT_RECOVERY_BLOCKED=true');
console.log('RECOVERY_CANNOT_INITIATE_CHARGE=true');
console.log('DARAJA_REFERENCE_NOT_FABRICATED=true');

const executor = {
    async execute(sql, parameters) {
        assert.match(sql, /op\.provider_code = \?/);
        assert.match(sql, /op\.provider_environment = \?/);
        assert.match(sql, /p\.reference = \?/);

        assert.deepEqual(parameters, [
            'paystack',
            'sandbox',
            reference,
            reference,
        ]);

        return [[payment]];
    },
};

const result = await findOnlinePaymentByProviderReference(
    'paystack',
    'sandbox',
    reference,
    executor,
);

assert.equal(result.providerReference, reference);
assert.equal(payment.providerReference, null);

await assert.rejects(() =>
    findOnlinePaymentByProviderReference(
        'paystack',
        'sandbox',
        reference,
        {
            async execute() {
                return [[payment, payment]];
            },
        },
    ),
);

await assert.rejects(() =>
    findOnlinePaymentByProviderReference(
        'paystack',
        'sandbox',
        reference,
        {
            async execute() {
                return [[{
                    ...payment,
                    mode: 'production',
                }]];
            },
        },
    ),
);

await assert.rejects(() =>
    findOnlinePaymentByProviderReference(
        'paystack',
        'sandbox',
        reference,
        {
            async execute() {
                return [[{
                    ...payment,
                    reference: 'incorrect-reference',
                }]];
            },
        },
    ),
);

console.log('INTERRUPTED_WEBHOOK_CORRELATION_VERIFIED=true');
console.log('AMBIGUOUS_CORRELATION_BLOCKED=true');
console.log('CROSS_ENVIRONMENT_CORRELATION_BLOCKED=true');

const config = createOnlinePaymentConfig({
    PAYMENTS_ENABLED: 'false',
    MPESA_PAYMENT_MIN_MINOR: '500',
    MPESA_PAYMENT_MAX_MINOR: '15000000',
});

assert.equal(config.mpesaLimits.minimumMinor, 500);
assert.equal(config.mpesaLimits.maximumMinor, 15000000);

for (const invalid of [
    { MPESA_PAYMENT_MIN_MINOR: '101' },
    { MPESA_PAYMENT_MAX_MINOR: '0' },
    { MPESA_PAYMENT_MAX_MINOR: 'invalid' },
    {
        MPESA_PAYMENT_MIN_MINOR: '10000',
        MPESA_PAYMENT_MAX_MINOR: '100',
    },
]) {
    assert.throws(() =>
        createOnlinePaymentConfig({
            PAYMENTS_ENABLED: 'false',
            ...invalid,
        }),
    );
}

console.log('CENTRAL_MPESA_LIMITS_VERIFIED=true');
console.log('INVALID_MPESA_LIMITS_BLOCKED=true');
console.log('OFFLINE_PAYMENT_RECOVERY_CONTRACTS_VERIFIED=true');
