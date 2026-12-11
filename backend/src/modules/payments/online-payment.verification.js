function unresolved(reason) {
    return Object.freeze({
        verified: false,
        reason,
    });
}

export function verifyCardEvidence(payment, evidence) {
    if (
        payment.method !== 'card' ||
        evidence?.provider !== 'paystack' ||
        evidence.status !== 'provider_success'
    ) {
        return unresolved('PROVIDER_SUCCESS_NOT_CONFIRMED');
    }

    if (
        evidence.providerReference !== payment.providerReference
    ) {
        return unresolved('REFERENCE_MISMATCH');
    }

    if (
        evidence.amountMinor !== payment.amountMinor ||
        evidence.currency !== payment.currency
    ) {
        return unresolved('AMOUNT_OR_CURRENCY_MISMATCH');
    }

    if (evidence.channel !== 'card') {
        return unresolved('CHANNEL_MISMATCH');
    }

    const expectedDomain = payment.mode === 'production'
        ? 'live'
        : 'test';

    if (evidence.domain !== expectedDomain) {
        return unresolved('ENVIRONMENT_MISMATCH');
    }

    return Object.freeze({
        verified: true,
        provider: 'paystack',
        providerReference: evidence.providerReference,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
    });
}

export function verifyMpesaEvidence(
    payment,
    providerEvidence,
    callbackEvidence,
) {
    if (
        payment.method !== 'mpesa' ||
        providerEvidence?.provider !== 'mpesa' ||
        providerEvidence.status !== 'provider_success'
    ) {
        return unresolved('PROVIDER_SUCCESS_NOT_CONFIRMED');
    }

    if (
        providerEvidence.providerReference !==
        payment.providerReference
    ) {
        return unresolved('REFERENCE_MISMATCH');
    }

    if (
        !callbackEvidence ||
        callbackEvidence.checkoutRequestId !==
            payment.providerReference ||
        callbackEvidence.merchantRequestId !==
            payment.merchantReference
    ) {
        return unresolved('CALLBACK_CORRELATION_FAILED');
    }

    if (
        callbackEvidence.amountMinor !== payment.amountMinor ||
        !callbackEvidence.receiptNumber
    ) {
        return unresolved('CALLBACK_AMOUNT_OR_RECEIPT_MISMATCH');
    }

    // The STK query adapter currently confirms the request
    // outcome, but does not independently establish all
    // settlement attributes contained in the callback.
    //
    // Callback evidence alone must not authorize settlement.

    return unresolved(
        'MPESA_AUTHORITATIVE_SETTLEMENT_EVIDENCE_REQUIRED',
    );
}

export function verifyPaystackMpesaEvidence(payment, evidence) {
    if (
        payment?.method !== 'mpesa' ||
        payment.provider !== 'paystack' ||
        evidence?.provider !== 'paystack' ||
        evidence.status !== 'provider_success'
    ) {
        return unresolved('PROVIDER_SUCCESS_NOT_CONFIRMED');
    }

    if (
        typeof payment.providerReference !== 'string' ||
        !payment.providerReference ||
        evidence.providerReference !== payment.providerReference
    ) {
        return unresolved('REFERENCE_MISMATCH');
    }

    if (
        !Number.isSafeInteger(payment.amountMinor) ||
        payment.amountMinor <= 0 ||
        payment.amountMinor % 100 !== 0 ||
        evidence.amountMinor !== payment.amountMinor ||
        payment.currency !== 'KES' ||
        evidence.currency !== 'KES'
    ) {
        return unresolved('AMOUNT_OR_CURRENCY_MISMATCH');
    }

    if (evidence.channel !== 'mobile_money') {
        return unresolved('CHANNEL_MISMATCH');
    }

    if (!['sandbox', 'production'].includes(payment.mode)) {
        return unresolved('ENVIRONMENT_MISMATCH');
    }

    const expectedDomain =
        payment.mode === 'production' ? 'live' : 'test';

    if (evidence.domain !== expectedDomain) {
        return unresolved('ENVIRONMENT_MISMATCH');
    }

    return Object.freeze({
        verified: true,
        method: 'mpesa',
        provider: 'paystack',
        providerReference: payment.providerReference,
        amountMinor: payment.amountMinor,
        currency: 'KES',
    });
}
