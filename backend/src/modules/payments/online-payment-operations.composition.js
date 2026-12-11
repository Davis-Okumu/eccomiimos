import {
    createPaymentInboxApplication,
} from './online-payment-inbox.composition.js';

import {
    createPaymentOperations,
} from './online-payment-operations.service.js';

export function composePaymentOperations({
    application,
    registry,
    activationAuthorized = false,
} = {}) {
    const runtime = application?.runtime;

    if (
        activationAuthorized !== true ||
        application?.ready !== true ||
        runtime?.ready !== true ||
        !runtime.repository ||
        !runtime.service ||
        registry?.enabled !== true ||
        typeof application?.reconciliation?.run !== 'function'
    ) {
        return Object.freeze({
            ready: false,
            webhook: null,
            operations: null,
            reason: 'PAYMENT_ACTIVATION_PENDING',
        });
    }

    const inbox = createPaymentInboxApplication({
        registry,
        paymentRepository: runtime.repository,
        enabled: true,
    });

    const operations = createPaymentOperations({
        inbox,
        reconciliation: application.reconciliation,
        enabled: true,
    });

    return Object.freeze({
        ready: operations.ready,
        webhook: inbox.webhook,
        operations,
        reason: null,
    });
}