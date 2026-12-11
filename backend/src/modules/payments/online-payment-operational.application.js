import {
    getPaymentApplication,
} from './online-payment.composition.js';

import {
    composePaymentOperations,
} from './online-payment-operations.composition.js';

export function createPaymentOperationalApplication({
    application = getPaymentApplication(),
} = {}) {
    const runtime = application.runtime;

    return composePaymentOperations({
        application,
        registry: runtime?.registry,
        activationAuthorized: runtime?.ready === true,
    });
}

let operationalApplication = null;

export function getPaymentOperationsApplication() {
    if (!operationalApplication) {
        operationalApplication =
            createPaymentOperationalApplication();
    }

    return operationalApplication;
}