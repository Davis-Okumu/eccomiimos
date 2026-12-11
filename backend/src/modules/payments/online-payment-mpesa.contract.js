import assert from 'node:assert/strict';

import {
    normalizeMpesaPhone,
} from './online-payment-phone.policy.js';

import {
    createOnlinePaymentConfig,
} from './online-payment.config.js';

import {
    createPaymentProviderRegistry,
} from './payment-provider.registry.js';

import {
    verifyPaystackMpesaEvidence,
    verifyMpesaEvidence,
} from './online-payment.verification.js';

import {
    calculateOnlineSettlement,
} from './online-payment-settlement.policy.js';

import {
    verifySettlementContracts,
} from './online-payment-settlement.contract.js';

assert.equal(
    normalizeMpesaPhone('0712345678'),
    '+254712345678',
);

assert.equal(
    normalizeMpesaPhone('254712345678'),
    '+254712345678',
);

assert.equal(
    normalizeMpesaPhone('+254112345678'),
    '+254112345678',
);

for (const invalid of [
    '',
    null,
    '12345',
    '+12025550123',
    '+2547123456789',
    '+254212345678',
]) {
    assert.throws(() => normalizeMpesaPhone(invalid));
}

console.log('MPESA_PHONE_VALIDATION_VERIFIED=true');

const env = {
    PAYMENTS_ENABLED: 'true',
    PAYMENTS_MODE: 'sandbox',
    PAYMENTS_TIMEOUT_MS: '30000',
    MPESA_ENABLED: 'true',
    MPESA_PAYMENT_PROVIDER: 'paystack',
    CARD_PAYMENTS_ENABLED: 'false',
    CARD_PAYMENT_PROVIDER: 'paystack',
    PAYSTACK_SECRET_KEY: 'sk_test_offline_contract_only',
    PAYSTACK_CALLBACK_URL:
        'https://example.invalid/payment-return',
};

const config = createOnlinePaymentConfig(env);

assert.equal(config.mpesa.enabled, true);
assert.equal(config.mpesa.provider, 'paystack');
assert.equal(config.card.enabled, false);

assert.throws(() => createOnlinePaymentConfig({
    ...env,
    PAYSTACK_SECRET_KEY: 'sk_live_wrong_environment',
}));

assert.throws(() => createOnlinePaymentConfig({
    ...env,
    MPESA_PAYMENT_PROVIDER: 'unsupported',
}));

console.log('DYNAMIC_CONFIGURATION_VERIFIED=true');

let initiations = 0;
let verifications = 0;

const reference = 'offline-test-001';

const registry = createPaymentProviderRegistry(env, {
    fetchImpl: async (url, options) => {
        assert.equal(
            url.origin,
            'https://api.paystack.co',
        );

        if (url.pathname === '/charge') {
            initiations++;

            const body = JSON.parse(options.body);

            assert.equal(body.reference, reference);
            assert.equal(body.amount, 250000);
            assert.equal(body.currency, 'KES');
            assert.equal(body.mobile_money.provider, 'mpesa');
            assert.equal(
                body.mobile_money.phone,
                '+254712345678',
            );
            assert.equal(body.card, undefined);

            return {
                ok: true,
                json: async () => ({
                    status: true,
                    data: {
                        reference,
                        status: 'pay_offline',
                    },
                }),
            };
        }

        if (
            url.pathname ===
            `/transaction/verify/${reference}`
        ) {
            verifications++;

            return {
                ok: true,
                json: async () => ({
                    status: true,
                    data: {
                        reference,
                        status: 'success',
                        amount: 250000,
                        currency: 'KES',
                        channel: 'mobile_money',
                        domain: 'test',
                    },
                }),
            };
        }

        throw new Error('Unexpected offline request.');
    },
});

assert.equal(registry.has('card'), false);
assert.equal(registry.has('mpesa'), true);

const provider = registry.get('mpesa');

assert.equal(provider.id, 'paystack');
assert.equal(registry.getPaystack(), provider);

const initiated = await provider.initiate({
    amountMinor: 250000,
    currency: 'KES',
    reference,
    email: 'customer@example.invalid',
    phone: '0712345678',
});

assert.equal(initiated.status, 'pending');
assert.equal(initiated.providerReference, reference);
assert.equal(initiated.checkoutUrl, null);

const evidence = await provider.verify(reference);

assert.equal(initiations, 1);
assert.equal(verifications, 1);

const intent = {
    id: 1,
    paymentId: 2,
    invoiceId: 3,
    clientId: 4,
    method: 'mpesa',
    provider: 'paystack',
    providerReference: reference,
    mode: 'sandbox',
    status: 'pending',
    currency: 'KES',
    amountMinor: 250000,
};

const verified = verifyPaystackMpesaEvidence(
    intent,
    evidence,
);

assert.equal(verified.verified, true);

for (const invalid of [
    { amountMinor: 250001 },
    { currency: 'USD' },
    { domain: 'live' },
    { channel: 'card' },
    { status: 'unresolved' },
    { providerReference: 'different' },
    { provider: 'mpesa' },
]) {
    assert.equal(
        verifyPaystackMpesaEvidence(
            intent,
            { ...evidence, ...invalid },
        ).verified,
        false,
    );
}

console.log('PAYSTACK_MPESA_EVIDENCE_VERIFIED=true');

const settlement = calculateOnlineSettlement({
    intent,
    evidence: verified,
    invoice: {
        id: 3,
        clientId: 4,
        currency: 'KES',
        totalAmount: '10000.0000',
        paidAmount: '5000.0000',
        propertySaleId: null,
        status: 'partially_paid',
    },
    payment: {
        id: 2,
        clientId: 4,
        reference,
        currency: 'KES',
        amount: '2500.0000',
        status: 'pending',
    },
});

assert.equal(settlement.paidAmount, '7500.00');
assert.equal(settlement.outstandingAmount, '2500.00');

console.log('MPESA_SETTLEMENT_CALCULATION_VERIFIED=true');

const directDaraja = verifyMpesaEvidence(
    {
        ...intent,
        provider: 'mpesa',
        merchantReference: 'merchant-test',
    },
    {
        provider: 'mpesa',
        status: 'provider_success',
        providerReference: reference,
    },
    {
        checkoutRequestId: reference,
        merchantRequestId: 'merchant-test',
        amountMinor: 250000,
        receiptNumber: 'TEST123',
    },
);

assert.equal(directDaraja.verified, false);

console.log('UNVERIFIED_DARAJA_SETTLEMENT_BLOCKED=true');

verifySettlementContracts();

console.log('EXISTING_CARD_SETTLEMENT_REGRESSION_VERIFIED=true');
console.log('OFFLINE_MPESA_PROVIDER_CONTRACTS_VERIFIED=true');
