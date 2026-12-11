import { z } from 'zod';

import {
    createOnlinePaymentRuntime,
} from './online-payment.runtime.js';

import {
    clientScope,
    parse,
    uuid,
} from '../invoices/finance.shared.js';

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

const initiationSchema = z.object({
    invoicePublicId: uuid,

    method: z.enum([
        'mpesa',
        'card',
    ]),

    amountMinor: z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    idempotencyKey: z.string()
        .regex(/^[A-Za-z0-9_-]{16,100}$/),
}).strict();

export function createPaymentExecutionHandlers({
    resolveRuntime,
    resolveClient,
}) {
    if (
        typeof resolveRuntime !== 'function' ||
        typeof resolveClient !== 'function'
    ) {
        throw new TypeError(
            'Payment HTTP dependencies are required.',
        );
    }

    function unavailable(res) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'ONLINE_PAYMENTS_UNAVAILABLE',
                message:
                    'Online payments are currently unavailable.',
            },
        });
    }

    async function initiate(req, res) {
        const input = parse(
            initiationSchema,
            req.body,
        );

        const clientId = clientScope(req.auth);

        const runtime = await resolveRuntime();

        if (
            runtime?.ready !== true ||
            !runtime.service
        ) {
            return unavailable(res);
        }

        // Customer identity and email must come from
        // authenticated server-side customer records.
        // Never accept either from the payment request.

        const client = await resolveClient(clientId);

        if (
            !client ||
            String(client.id) !== String(clientId) ||
            typeof client.email !== 'string' ||
            !client.email
        ) {
            return unavailable(res);
        }

        const payment = await runtime.service.initiate(
            input,
            client,
        );

        res.set('Cache-Control', 'no-store');

        return sendSuccess(res, payment);
    }

    async function getStatus(req, res) {
        const publicId = parse(
            uuid,
            req.params.publicId,
        );

        const clientId = clientScope(req.auth);

        const runtime = await resolveRuntime();

        if (
            runtime?.ready !== true ||
            !runtime.service
        ) {
            return unavailable(res);
        }

        const payment = await runtime.service.getStatus(
            publicId,
            clientId,
        );

        res.set('Cache-Control', 'no-store');

        return sendSuccess(res, payment);
    }

    return Object.freeze({
        initiate,
        getStatus,
    });
}

// Default application composition remains fail-closed.
// A verified customer resolver and mandatory system audit
// adapter must be supplied before runtime activation.

const executionHandlers = createPaymentExecutionHandlers({
    resolveRuntime: () => createOnlinePaymentRuntime(),

    resolveClient: async () => {
        throw new Error(
            'Live customer payment resolution is not activated.',
        );
    },
});

export const initiateCustomerOnlinePayment =
    executionHandlers.initiate;

export const getCustomerOnlinePaymentStatus =
    executionHandlers.getStatus;
