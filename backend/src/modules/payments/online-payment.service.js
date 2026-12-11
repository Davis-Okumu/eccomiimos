import {
    resolveStoredPaymentProvider,
    assertStoredInitiationProvider,
    resolveStoredProviderReference,
} from './online-payment-recovery.policy.js';

import {
    normalizeMpesaPhone,
} from './online-payment-phone.policy.js';

import {
    randomUUID,
    createHash,
} from 'node:crypto';

import {
    assertOnlinePaymentMethod,
    assertPaymentAmount,
    assertPaymentOwnership,
} from './online-payment.policy.js';

import {
    verifyCardEvidence,
    verifyPaystackMpesaEvidence,
    verifyMpesaEvidence,
} from './online-payment.verification.js';

const requiredOperations = Object.freeze([
    'reservePayment',
    'claimInitiation',
    'saveInitiation',
    'markUncertain',
    'findOwnedPayment',
    'findPaymentByProviderReference',
    'saveCallbackEvidence',
    'markReviewRequired',
    'settleVerifiedPayment',
]);

export function createOnlinePaymentService({
    registry,
    repository,
    limits,
    ready = false,
}) {
    if (!registry || !repository || !limits) {
        throw new Error('Payment dependencies missing.');
    }

    for (const operation of requiredOperations) {
        if (typeof repository[operation] !== 'function') {
            throw new Error(
                `Missing payment repository operation: ${operation}`,
            );
        }
    }

    function assertReady() {
        if (ready !== true || registry.enabled !== true) {
            throw new Error('Online payments are unavailable.');
        }
    }

    function listMethods() {
        return registry.listMethods().map(method => ({
            ...method,
            available:
                ready === true &&
                registry.enabled === true &&
                method.configured === true &&
                (method.code === 'card' ||
                    (method.code === 'mpesa' &&
                     method.provider === 'paystack')),
        }));
    }

    async function initiate(input, client) {
        assertReady();

        const method = assertOnlinePaymentMethod(input.method);

        // M-Pesa remains unavailable until authoritative
        // settlement verification is connected.
        if (
            method === 'mpesa' &&
            registry.get(method).id !== 'paystack'
        ) {
            throw new Error('M-Pesa settlement is not ready.');
        }

        if (
            !client?.id ||
            typeof input.idempotencyKey !== 'string' ||
            !/^[A-Za-z0-9_-]{16,100}$/.test(input.idempotencyKey)
        ) {
            throw new Error('Invalid payment request.');
        }

        const provider = registry.get(method);
        const methodLimits = limits[method];

        if (!methodLimits) {
            throw new Error('Payment limits are unavailable.');
        }

        const phone = method === 'mpesa'
            ? normalizeMpesaPhone(client.phone)
            : null;

        const amountMinor = input.amountMinor;

        if (
            !Number.isSafeInteger(amountMinor) ||
            amountMinor <= 0
        ) {
            throw new Error('Invalid payment amount.');
        }

        const requestHash = createHash('sha256')
            .update(JSON.stringify([
                String(client.id),
                input.invoicePublicId,
                method,
                amountMinor,
                ...(method === 'mpesa' ? [phone] : []),
            ]))
            .digest('hex');

        // Repository must perform ownership checks, invoice
        // eligibility, balance checks, idempotency and
        // reservation under a database transaction.

        const payment = await repository.reservePayment({
            clientId: client.id,
            invoicePublicId: input.invoicePublicId,
            method,
            amountMinor,
            currency: 'KES',
            mode: registry.mode,
            idempotencyKey: input.idempotencyKey,
            requestHash,
            reference: randomUUID(),
            limits: methodLimits,
        });

        assertPaymentOwnership(payment, client.id);

        assertStoredInitiationProvider(
            payment,
            provider,
            registry.mode,
        );

        if (payment.mode !== registry.mode) {
            throw new Error(
                'Payment environment mismatch.',
            );
        }

        if (payment.requestHash !== requestHash) {
            throw new Error('Idempotency request mismatch.');
        }

        assertPaymentAmount({
            method,
            amountMinor,
            outstandingMinor: payment.eligibleAmountMinor,
            ...methodLimits,
        });

        if (payment.status !== 'created') {
            return publicPayment(payment);
        }

        // Atomic claim prevents simultaneous provider requests.

        const claimed = await repository.claimInitiation(
            payment.publicId,
        );

        if (!claimed) {
            return publicPayment(
                await repository.findOwnedPayment(
                    payment.publicId,
                    client.id,
                ),
            );
        }

        try {
            const result = await provider.initiate({
                amountMinor: payment.amountMinor,
                currency: payment.currency,
                reference: payment.reference,
                email: client.email,
                ...(method === 'mpesa' ? { phone } : {}),
            });

            const updated = await repository.saveInitiation(
                payment.publicId,
                result,
            );

            return publicPayment(updated);
        } catch {
            // Never automatically repeat an uncertain charge.

            await repository.markUncertain(
                payment.publicId,
                'PROVIDER_INITIATION_UNCONFIRMED',
            );

            return Object.freeze({
                publicId: payment.publicId,
                status: 'uncertain',
                method,
                action: 'await_verification',
            });
        }
    }

    async function reconcile(payment) {
        assertReady();

        if (payment.status === 'verified') {
            return publicPayment(payment);
        }

        if (!['pending', 'uncertain'].includes(payment.status)) {
            return publicPayment(payment);
        }

        // Never verify a payment against credentials from
        // a different provider environment.
        if (
            payment.mode !== registry.mode ||
            !registry.has(payment.method)
        ) {
            return publicPayment(payment);
        }

        const provider = resolveStoredPaymentProvider(
            registry,
            payment,
        );

        const reference =
            resolveStoredProviderReference(payment);

        if (!reference) {
            await repository.markReviewRequired(
                payment.publicId,
                'MISSING_PROVIDER_REFERENCE',
            );

            return {
                publicId: payment.publicId,
                status: 'review_required',
            };
        }

        const evidence = await provider.verify(reference);

        if (evidence.status !== 'provider_success') {
            return publicPayment(payment);
        }

        const candidate = {
            ...payment,
            providerReference: reference,
        };

        const verification = payment.method === 'card'
            ? verifyCardEvidence(candidate, evidence)
            : payment.provider === 'paystack'
                ? verifyPaystackMpesaEvidence(candidate, evidence)
                : verifyMpesaEvidence(
                candidate,
                evidence,
                payment.callbackEvidence,
            );

        if (!verification.verified) {
            await repository.markReviewRequired(
                payment.publicId,
                verification.reason,
            );

            return {
                publicId: payment.publicId,
                status: 'review_required',
            };
        }

        // Repository must independently enforce immutable
        // amount/reference matching and exactly-once settlement.
        // No administrator identity may be fabricated.

        const settled = await repository.settleVerifiedPayment({
            paymentPublicId: payment.publicId,
            evidence: verification,
        });

        return publicPayment(settled);
    }

    async function getStatus(publicId, clientId) {
        const payment = await repository.findOwnedPayment(
            publicId,
            clientId,
        );

        return publicPayment(
            assertPaymentOwnership(payment, clientId),
        );
    }

    return Object.freeze({
        listMethods,
        initiate,
        reconcile,
        getStatus,
    });
}

function publicPayment(payment) {
    if (!payment) {
        throw new Error('Payment not found.');
    }

    return Object.freeze({
        publicId: payment.publicId,
        method: payment.method,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        status: payment.status,
        checkoutUrl: payment.status === 'pending'
            ? payment.checkoutUrl ?? null
            : null,
    });
}
