import {
    parseMpesaCallback,
    parsePaystackWebhook,
} from './online-payment.callbacks.js';

import {
    assertWebhookBody,
    assertProviderEnvironment,
    assertWebhookReference,
    assertWebhookCorrelation,
    createWebhookIdentity,
    sanitizeWebhookResult,
} from './online-payment-webhook.policy.js';

export function createPaymentWebhookService({
    registry,
    repository,
    inbox,
    enabled = false,
    parseCard = parsePaystackWebhook,
    parseMobile = parseMpesaCallback,
} = {}) {
    if (!registry || !repository || !inbox) {
        throw new Error('Webhook dependencies missing.');
    }

    for (const operation of [
        'findPaymentByProviderReference',
    ]) {
        if (typeof repository[operation] !== 'function') {
            throw new Error(
                `Missing webhook repository operation: ${operation}`,
            );
        }
    }

    if (typeof inbox.enqueueUnique !== 'function') {
        throw new Error('Durable webhook inbox required.');
    }

    function assertEnabled() {
        if (
            enabled !== true ||
            registry.enabled !== true
        ) {
            throw new Error('Webhook processing unavailable.');
        }

        return assertProviderEnvironment(registry.mode);
    }

    async function enqueue(event) {
        // The concrete inbox must atomically enforce uniqueness.
        // No in-memory duplicate tracking is sufficient.

        const result = await inbox.enqueueUnique(
            Object.freeze(event),
        );

        if (
            !result ||
            typeof result.inserted !== 'boolean'
        ) {
            throw new Error('Webhook persistence not confirmed.');
        }

        return sanitizeWebhookResult({
            accepted: true,
            duplicate: !result.inserted,
            disposition: result.inserted
                ? 'queued'
                : 'duplicate',
        });
    }

    async function receivePaystack({
        rawBody,
        signature,
    }) {
        const mode = assertEnabled();

        assertWebhookBody(rawBody);

        const legacySignature =
            typeof signature === 'string' &&
            /^[a-f0-9]{128}$/i.test(signature);

        const timestampedSignature =
            typeof signature?.signingHeader === 'string' &&
            signature.signingHeader.length > 0 &&
            signature.signingHeader.length <= 4096;

        if (!legacySignature && !timestampedSignature) {
            throw new Error('Invalid webhook authentication.');
        }

        const provider = (registry.getPaystack?.() ?? registry.get('card'));

        // The existing parser verifies the raw-body signature
        // before accepting any event content.

        const event = await parseCard(
            provider,
            rawBody,
            signature,
        );

        if (!event || event.ignored === true) {
            return sanitizeWebhookResult({
                accepted: true,
                disposition: 'ignored',
            });
        }

        // Support only the normalized reference fields.
        // Never persist the original provider request.

        const reference = assertWebhookReference(
            event.providerReference ?? event.reference,
        );

        const identity = createWebhookIdentity({
            provider: 'paystack',
            mode,
            eventType: 'charge.success',
            reference,
        });

        return enqueue({
            identity,
            provider: 'paystack',
            mode,
            eventType: 'charge.success',
            reference,
            signatureVerified: true,
            evidence: Object.freeze({
                providerReference: reference,
            }),
        });
    }

    async function receiveMpesa({ rawBody }) {
        const mode = assertEnabled();

        assertWebhookBody(rawBody);

        if (!registry.has('mpesa')) {
            throw new Error('Mobile payment processing unavailable.');
        }

        let body;

        try {
            body = JSON.parse(rawBody.toString('utf8'));
        } catch {
            throw new Error('Invalid mobile payment callback.');
        }

        const event = await parseMobile(body);

        const reference = assertWebhookReference(
            event.checkoutRequestId,
        );

        const payment =
            await repository.findPaymentByProviderReference(
                'mpesa',
                mode,
                reference,
            );

        assertWebhookCorrelation({
            payment,
            provider: 'mpesa',
            mode,
            reference,
        });

        if (
            event.merchantRequestId !==
            payment.merchantReference
        ) {
            throw new Error('Merchant reference correlation failed.');
        }

        const evidence = Object.freeze({
            provider: 'mpesa',
            checkoutRequestId: reference,
            merchantRequestId: event.merchantRequestId,
            resultCode: event.resultCode,
            successful: event.successful === true,
            amountMinor: event.amountMinor ?? null,
            receiptNumber: event.receiptNumber ?? null,
        });

        // M-Pesa callback correlation is not authentication.
        // Store this only as untrusted supporting evidence.
        // It cannot directly authorize settlement.

        const identity = createWebhookIdentity({
            provider: 'mpesa',
            mode,
            eventType: 'stk.callback',
            reference,
        });

        return enqueue({
            identity,
            provider: 'mpesa',
            mode,
            eventType: 'stk.callback',
            reference,
            signatureVerified: false,
            evidence,
        });
    }

    return Object.freeze({
        receivePaystack,
        receiveMpesa,
    });
}
