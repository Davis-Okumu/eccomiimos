import {
    sendSuccess,
} from '../../utils/response.utils.js';

import {
    createPaymentProviderRegistry,
} from './payment-provider.registry.js';

import {
    getOnlinePaymentReadiness,
} from './online-payment.readiness.js';

const methods = Object.freeze([
    Object.freeze({
        code: 'mpesa',
        name: 'M-Pesa',
    }),
    Object.freeze({
        code: 'card',
        name: 'Debit or credit card',
    }),
]);

export function buildPaymentAvailability({
    registry,
    administrator = false,
} = {}) {
    const readiness = registry
        ? getOnlinePaymentReadiness(registry)
        : null;

    const configured = registry
        ? registry.listMethods()
        : [];

    const result = {
        currency: 'KES',
        available: false,

        methods: methods.map(method => {
            const provider = configured.find(
                item => item.code === method.code,
            );

            const entry = {
                code: method.code,
                name: method.name,
                available: false,
            };

            if (administrator) {
                entry.configured =
                    provider?.configured === true;

                entry.reason =
                    'FINANCIAL_INTEGRATION_PENDING';
            }

            return entry;
        }),
    };

    if (administrator) {
        result.enabled = registry?.enabled === true;
        result.mode = registry?.mode ?? null;

        result.capabilities = {
            persistenceConnected:
                readiness?.persistenceConnected === true,

            settlementConnected:
                readiness?.settlementConnected === true,

            webhookRoutesConnected:
                readiness?.webhookRoutesConnected === true,

            reconciliationConnected:
                readiness?.reconciliationConnected === true,

            refundsConnected:
                readiness?.refundsConnected === true,
        };
    }

    return result;
}

function resolveRegistry() {
    try {
        return createPaymentProviderRegistry(process.env);
    } catch {
        // Invalid configuration must not expose credentials
        // or enable payment initiation.
        return null;
    }
}

export function getCustomerOnlinePaymentMethods(req, res) {
    return sendSuccess(
        res,
        buildPaymentAvailability({
            registry: resolveRegistry(),
        }),
    );
}

export function getAdministratorOnlinePaymentReadiness(req, res) {
    return sendSuccess(
        res,
        buildPaymentAvailability({
            registry: resolveRegistry(),
            administrator: true,
        }),
    );
}