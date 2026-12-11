import {
    createPaymentProviderRegistry,
} from './payment-provider.registry.js';

import {
    createOnlinePaymentRepository,
} from './online-payment.repository.js';

import {
    createOnlinePaymentService,
} from './online-payment.service.js';

import {
    getOnlinePaymentReadiness,
} from './online-payment.readiness.js';

function parseLimit(value, name) {
    if (
        typeof value !== 'string' ||
        !/^[1-9]\d{0,14}$/.test(value)
    ) {
        throw new Error(`Invalid payment limit: ${name}`);
    }

    const parsed = Number(value);

    if (!Number.isSafeInteger(parsed)) {
        throw new Error(`Invalid payment limit: ${name}`);
    }

    return parsed;
}

export function createOnlinePaymentRuntime({
    env = process.env,
    writeAudit,
    providerOptions = {},
} = {}) {
    const registry = createPaymentProviderRegistry(
        env,
        providerOptions,
    );

    const readiness = getOnlinePaymentReadiness(registry);

    // Deliberately disabled until route registration,
    // migrations, audit composition, manual payment
    // coordination and runtime acceptance tests pass.

    const activationAuthorized = false;

    if (!registry.enabled || !activationAuthorized) {
        return Object.freeze({
            ready: false,
            registry,
            readiness,
            service: null,
            repository: null,
        });
    }

    if (typeof writeAudit !== 'function') {
        throw new Error(
            'System financial audit adapter required.',
        );
    }

    const minimumMinor = parseLimit(
        env.CARD_PAYMENT_MIN_MINOR,
        'CARD_PAYMENT_MIN_MINOR',
    );

    const maximumMinor = parseLimit(
        env.CARD_PAYMENT_MAX_MINOR,
        'CARD_PAYMENT_MAX_MINOR',
    );

    if (maximumMinor < minimumMinor) {
        throw new Error('Invalid card payment limits.');
    }

    const repository = createOnlinePaymentRepository({
        registry,
        writeAudit,
    });

    const service = createOnlinePaymentService({
        registry,
        repository,
        limits: {
            mpesa: {
                minimumMinor: parseLimit(
                    env.MPESA_PAYMENT_MIN_MINOR || '100',
                    'MPESA_PAYMENT_MIN_MINOR',
                ),
                maximumMinor: parseLimit(
                    env.MPESA_PAYMENT_MAX_MINOR || '15000000',
                    'MPESA_PAYMENT_MAX_MINOR',
                ),
            },
            card: {
                minimumMinor,
                maximumMinor,
            },
        },
        ready: activationAuthorized,
    });

    return Object.freeze({
        ready: activationAuthorized,
        registry,
        readiness,
        service,
        repository,
    });
}
