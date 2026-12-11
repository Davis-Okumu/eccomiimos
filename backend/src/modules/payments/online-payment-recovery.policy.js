const associations = Object.freeze({
    card: Object.freeze(['paystack']),
    mpesa: Object.freeze(['mpesa', 'paystack']),
});

function validAssociation(payment) {
    return (
        payment &&
        Object.hasOwn(associations, payment.method) &&
        associations[payment.method].includes(payment.provider)
    );
}

export function resolveStoredPaymentProvider(registry, payment) {
    if (
        registry?.enabled !== true ||
        !validAssociation(payment)
    ) {
        throw new Error('Invalid stored payment provider.');
    }

    if (
        !['sandbox', 'production'].includes(payment.mode) ||
        payment.mode !== registry.mode
    ) {
        throw new Error('Stored payment environment mismatch.');
    }

    const adapter =
        payment.provider === 'paystack' &&
        typeof registry.getPaystack === 'function'
            ? registry.getPaystack()
            : registry.get(payment.method);

    if (
        adapter?.id !== payment.provider ||
        typeof adapter.verify !== 'function'
    ) {
        throw new Error('Stored payment provider unavailable.');
    }

    return Object.freeze({
        id: adapter.id,
        verify: reference => adapter.verify(reference),
    });
}

export function assertStoredInitiationProvider(
    payment,
    provider,
    mode,
) {
    if (
        !validAssociation(payment) ||
        !provider ||
        !['sandbox', 'production'].includes(mode) ||
        payment.provider !== provider.id ||
        payment.mode !== mode
    ) {
        throw new Error('Payment initiation provider mismatch.');
    }

    return payment;
}

export function resolveStoredProviderReference(payment) {
    if (!validAssociation(payment)) {
        throw new Error('Invalid stored payment association.');
    }

    const reference =
        payment.providerReference ||
        (
            payment.provider === 'paystack'
                ? payment.reference
                : null
        );

    if (reference === null || reference === undefined) {
        return null;
    }

    if (
        typeof reference !== 'string' ||
        !/^[A-Za-z0-9_.=-]{1,100}$/.test(reference)
    ) {
        throw new Error('Invalid stored payment reference.');
    }

    return reference;
}
