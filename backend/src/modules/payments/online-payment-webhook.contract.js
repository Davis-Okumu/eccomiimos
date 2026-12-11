import assert from 'node:assert/strict';

import {
    assertWebhookBody,
    assertWebhookCorrelation,
    createWebhookIdentity,
} from './online-payment-webhook.policy.js';

import {
    createPaymentWebhookService,
} from './online-payment-webhook.service.js';

export async function verifyPaymentWebhookContracts() {
    assert.throws(() => assertWebhookBody('invalid'));
    assert.throws(() => assertWebhookBody(Buffer.alloc(0)));
    assert.throws(() => assertWebhookBody(Buffer.alloc(262145)));

    const identityInput = {
        provider: 'paystack',
        mode: 'sandbox',
        eventType: 'charge.success',
        reference: 'demo-reference-001',
    };

    const first = createWebhookIdentity(identityInput);

    assert.equal(first.length, 64);
    assert.equal(first, createWebhookIdentity(identityInput));

    assert.notEqual(
        first,
        createWebhookIdentity({
            ...identityInput,
            mode: 'production',
        }),
    );

    const payment = {
        publicId: 'synthetic-payment',
        provider: 'mpesa',
        method: 'mpesa',
        mode: 'sandbox',
        providerReference: 'demo-checkout-001',
        merchantReference: 'demo-merchant-001',
    };

    assert.throws(() => assertWebhookCorrelation({
        payment,
        provider: 'mpesa',
        mode: 'production',
        reference: 'demo-checkout-001',
    }));

    const events = new Map();

    // Test-only inbox. Never use this as production storage.

    const inbox = {
        async enqueueUnique(event) {
            if (events.has(event.identity)) {
                return { inserted: false };
            }

            events.set(event.identity, event);

            return { inserted: true };
        },
    };

    const registry = {
        enabled: true,
        mode: 'sandbox',
        has: method => method === 'mpesa',
        get: () => ({
            id: 'paystack',
        }),
    };

    const repository = {
        async findPaymentByProviderReference(
            provider,
            mode,
            reference,
        ) {
            assert.equal(provider, 'mpesa');
            assert.equal(mode, 'sandbox');

            return reference === payment.providerReference
                ? payment
                : null;
        },
    };

    const dependencies = {
        registry,
        repository,
        inbox,

        parseCard: async (provider, rawBody, signature) => {
            assert.equal(provider.id, 'paystack');
            assert.ok(Buffer.isBuffer(rawBody));

            if (signature !== 'a'.repeat(128)) {
                throw new Error('Synthetic authentication rejected.');
            }

            return {
                reference: 'demo-reference-001',
            };
        },

        parseMobile: async () => ({
            checkoutRequestId: 'demo-checkout-001',
            merchantRequestId: 'demo-merchant-001',
            resultCode: 0,
            successful: true,
            amountMinor: 10000,
            receiptNumber: 'DEMORECEIPT',
        }),
    };

    const disabled = createPaymentWebhookService(
        dependencies,
    );

    await assert.rejects(() => disabled.receivePaystack({
        rawBody: Buffer.from('{}'),
        signature: 'a'.repeat(128),
    }));

    assert.equal(events.size, 0);

    const service = createPaymentWebhookService({
        ...dependencies,
        enabled: true,
    });

    await assert.rejects(() => service.receivePaystack({
        rawBody: Buffer.from('{}'),
        signature: 'invalid',
    }));

    await assert.rejects(() => service.receivePaystack({
        rawBody: Buffer.from('{}'),
        signature: 'b'.repeat(128),
    }));

    assert.equal(events.size, 0);

    const accepted = await service.receivePaystack({
        rawBody: Buffer.from('{}'),
        signature: 'a'.repeat(128),
    });

    assert.equal(accepted.disposition, 'queued');

    const duplicate = await service.receivePaystack({
        rawBody: Buffer.from('{}'),
        signature: 'a'.repeat(128),
    });

    assert.equal(duplicate.duplicate, true);
    assert.equal(events.size, 1);

    const mobile = await service.receiveMpesa({
        rawBody: Buffer.from('{}'),
    });

    assert.equal(mobile.disposition, 'queued');
    assert.equal(events.size, 2);

    const mobileEvent = [...events.values()]
        .find(event => event.provider === 'mpesa');

    assert.equal(mobileEvent.signatureVerified, false);

    const cardEvent = [...events.values()]
        .find(event => event.provider === 'paystack');

    assert.equal(cardEvent.signatureVerified, true);

    const conflict = createPaymentWebhookService({
        ...dependencies,
        enabled: true,
        parseMobile: async () => ({
            checkoutRequestId: 'demo-checkout-001',
            merchantRequestId: 'incorrect-merchant',
        }),
    });

    await assert.rejects(() => conflict.receiveMpesa({
        rawBody: Buffer.from('{}'),
    }));

    assert.equal(events.size, 2);

    console.log('WEBHOOK_BODY_LIMITS_VERIFIED=true');
    console.log('ENVIRONMENT_SCOPED_IDENTITY_VERIFIED=true');
    console.log('DISABLED_PROCESSING_REJECTED=true');
    console.log('INVALID_SIGNATURE_REJECTED=true');
    console.log('DUPLICATE_INBOX_CONTRACT_VERIFIED=true');
    console.log('MPESA_CORRELATION_VERIFIED=true');
    console.log('MPESA_EVIDENCE_UNTRUSTED=true');
    console.log('CONFLICTING_CORRELATION_REJECTED=true');
    console.log('OFFLINE_WEBHOOK_CONTRACTS_VERIFIED=true');
}

await verifyPaymentWebhookContracts();