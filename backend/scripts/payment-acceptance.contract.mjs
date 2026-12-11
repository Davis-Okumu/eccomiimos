import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
    createOnlinePaymentService,
} from '../src/modules/payments/online-payment.service.js';

import {
    verifySettlementContracts,
} from '../src/modules/payments/online-payment-settlement.contract.js';

import {
    createPaymentApi,
} from '../frontend/src/features/payments/payment.api.js';

import {
    createAdminPaymentApi,
} from '../admin/src/features/payments/admin-payment.api.js';

import {
    normalizeInvoice,
    moneyMinor,
    loadCustomerPaymentWorkspace,
    paymentSessionScope,
} from '../frontend/src/features/payments/payment-workspace.read.js';

import {
    loadAdminPaymentWorkspace,
} from '../admin/src/features/payments/payment-workspace.read.js';

// ============================================================
// SIMULATED PAYMENT LIFECYCLE
// ============================================================

// All records exist in memory and all provider operations
// are synthetic. No real provider adapter is used here.

const records = new Map();

let initiationCalls = 0;
let verificationCalls = 0;
let settlementCalls = 0;

let mismatchedEvidence = false;

const fakeProvider = {
    id: 'paystack',

    async initiate(input) {
        initiationCalls++;

        return {
            status: 'pending',
            providerReference: input.reference,
            checkoutUrl: null,
        };
    },

    async verify(reference) {
        verificationCalls++;

        const record = [...records.values()].find(
            item => item.providerReference === reference
        );

        assert.ok(record);

        return {
            provider: 'paystack',
            providerReference: reference,
            status: 'provider_success',

            amountMinor: mismatchedEvidence
                ? record.amountMinor + 100
                : record.amountMinor,

            currency: 'KES',
            domain: 'test',
            channel: 'card',
        };
    },
};

const registry = {
    enabled: true,
    mode: 'sandbox',

    has(method) {
        return method === 'card';
    },

    get(method) {
        assert.equal(method, 'card');

        return fakeProvider;
    },

    getPaystack() {
        return fakeProvider;
    },

    listMethods() {
        return [
            {
                code: 'card',
                name: 'Card',
                provider: 'paystack',
                configured: true,
            },
        ];
    },
};

function find(publicId) {
    return [...records.values()].find(
        record => record.publicId === publicId
    ) ?? null;
}

const repository = {
    async reservePayment(input) {
        const key = String(input.clientId) +
            ':' + input.idempotencyKey;

        const previous = records.get(key);

        if (previous) {
            return { ...previous };
        }

        const record = {
            ...input,

            publicId: randomUUID(),
            provider: 'paystack',
            status: 'created',

            eligibleAmountMinor: 1000000,

            providerReference: null,
            checkoutUrl: null,
        };

        records.set(key, record);

        return { ...record };
    },

    async claimInitiation(publicId) {
        const record = find(publicId);

        if (!record || record.status !== 'created') {
            return false;
        }

        record.status = 'initiating';

        return true;
    },

    async saveInitiation(publicId, result) {
        const record = find(publicId);

        Object.assign(record, result);

        return { ...record };
    },

    async markUncertain(publicId) {
        find(publicId).status = 'uncertain';
    },

    async findOwnedPayment(publicId, clientId) {
        const record = find(publicId);

        return record?.clientId === clientId
            ? { ...record }
            : null;
    },

    async findPaymentByProviderReference() {
        return null;
    },

    async saveCallbackEvidence() {
        throw new Error(
            'Webhook fixtures are tested by their own contracts.'
        );
    },

    async markReviewRequired(publicId) {
        find(publicId).status = 'review_required';
    },

    async settleVerifiedPayment({
        paymentPublicId,
        evidence,
    }) {
        const record = find(paymentPublicId);

        assert.equal(evidence.verified, true);
        assert.equal(evidence.amountMinor, record.amountMinor);
        assert.equal(evidence.currency, record.currency);

        if (record.status !== 'verified') {
            settlementCalls++;

            record.status = 'verified';
        }

        return { ...record };
    },
};

const limits = {
    card: {
        minimumMinor: 100,
        maximumMinor: 1000000,
    },
};

const service = createOnlinePaymentService({
    registry,
    repository,
    limits,

    // This value applies only to the isolated fake service.
    // The actual application runtime remains hard-locked.
    ready: true,
});

const lockedService = createOnlinePaymentService({
    registry,
    repository,
    limits,
    ready: false,
});

const client = {
    id: 1,
    email: 'customer@example.invalid',
};

const invoiceId = randomUUID();

const request = {
    invoicePublicId: invoiceId,
    method: 'card',
    amountMinor: 10000,
    idempotencyKey: 'offline_acceptance_payment_001',
};

await assert.rejects(() =>
    lockedService.initiate(request, client)
);

assert.equal(initiationCalls, 0);

const initiated = await service.initiate(
    request,
    client
);

assert.equal(initiated.status, 'pending');
assert.equal(initiationCalls, 1);

const duplicate = await service.initiate(
    request,
    client
);

assert.equal(
    duplicate.publicId,
    initiated.publicId
);

assert.equal(initiationCalls, 1);

await assert.rejects(() =>
    service.initiate({
        ...request,
        amountMinor: 20000,
    }, client)
);

assert.equal(initiationCalls, 1);

await assert.rejects(() =>
    service.getStatus(initiated.publicId, 999)
);

const pending = find(initiated.publicId);

assert.equal(pending.status, 'pending');

const settled = await service.reconcile({
    ...pending,
});

assert.equal(settled.status, 'verified');
assert.equal(verificationCalls, 1);
assert.equal(settlementCalls, 1);

await service.reconcile({
    ...find(initiated.publicId),
});

assert.equal(verificationCalls, 1);
assert.equal(settlementCalls, 1);

const second = await service.initiate({
    ...request,

    idempotencyKey:
        'offline_acceptance_payment_002',
}, client);

mismatchedEvidence = true;

const review = await service.reconcile({
    ...find(second.publicId),
});

assert.equal(
    review.status,
    'review_required'
);

assert.equal(settlementCalls, 1);

const settlementResult =
    await verifySettlementContracts();

assert.equal(
    settlementResult.partialSettlement,
    true
);

assert.equal(
    settlementResult.fullSettlement,
    true
);

assert.equal(
    settlementResult.zeroBalance,
    true
);

console.log('SIMULATED_PAYMENT_INITIATION_VERIFIED=true');
console.log('DISABLED_SERVICE_REJECTS_INITIATION=true');
console.log('DUPLICATE_PROVIDER_INITIATION_BLOCKED=true');
console.log('IDEMPOTENCY_PAYLOAD_MISMATCH_BLOCKED=true');
console.log('CUSTOMER_PAYMENT_OWNERSHIP_VERIFIED=true');
console.log('INDEPENDENT_PROVIDER_VERIFICATION_VERIFIED=true');
console.log('SIMULATED_DUPLICATE_SETTLEMENT_BLOCKED=true');
console.log('AMOUNT_MISMATCH_SETTLEMENT_BLOCKED=true');
console.log('FINANCIAL_SETTLEMENT_CONTRACT_VERIFIED=true');

// ============================================================
// CUSTOMER AND ADMINISTRATOR API CONTRACTS
// ============================================================

const invoice = {
    publicId: invoiceId,
    reference: 'OFFLINE-INV-001',
    currency: 'KES',
    totalAmount: '500.0000',
    paidAmount: '100.0000',
    outstandingAmount: '400.0000',
    status: 'partially_paid',
};

const financialPayment = {
    publicId: initiated.publicId,
    reference: 'OFFLINE-PAY-001',
    invoiceReference: invoice.reference,
    methodCode: 'card',
    methodName: 'Card',
    amount: '100.0000',
    currency: 'KES',
    status: 'completed',
};

function success(data) {
    return {
        success: true,
        data,
    };
}

function page(items) {
    return {
        success: true,
        data: items,

        metadata: {
            pagination: {
                page: 1,
                limit: 20,
                total: items.length,
            },
        },
    };
}

const controller = new AbortController();

const calls = [];

const customerApi = createPaymentApi({
    async request(options) {
        assert.equal(
            options.feature,
            'livePayments'
        );

        assert.equal(
            options.signal,
            controller.signal
        );

        assert.equal(options.method, 'GET');

        calls.push(options.path);

        switch (options.path) {
            case '/client/payments/online/methods':
                return success({
                    currency: 'KES',
                    available: false,
                    methods: [
                        {
                            code: 'mpesa',
                            available: false,
                        },
                        {
                            code: 'card',
                            available: false,
                        },
                    ],
                });

            case '/client/invoices':
                return page([invoice]);

            case '/client/payments':
                return page([financialPayment]);

            default:
                throw new Error(
                    'Unexpected customer endpoint.'
                );
        }
    },
});

const customerWorkspace =
    await loadCustomerPaymentWorkspace(
        customerApi,
        controller.signal,
        1
    );

assert.equal(customerWorkspace.sections.length, 3);

assert.equal(
    customerWorkspace.sections[1].rows[0][3],
    'KES 400.00'
);

assert.equal(calls.length, 3);

assert.equal(
    paymentSessionScope({
        isAuthenticated: true,
        fullyAuthenticated: true,
        previewActive: true,
        customer: {
            publicId: invoiceId,
        },
    }, 'customer'),
    null
);

let administratorAuthorized = false;
let administratorCalls = 0;

const adminApi = createAdminPaymentApi({
    authorized: () => administratorAuthorized,

    async request(options) {
        assert.equal(options.method, 'GET');
        assert.equal(
            options.signal,
            controller.signal
        );

        administratorCalls++;

        switch (options.path) {
            case '/admin/payments/online/readiness':
                return success({
                    mode: 'sandbox',
                    enabled: true,
                    available: false,

                    capabilities: {
                        persistenceConnected: true,
                        settlementConnected: false,
                    },

                    methods: [
                        {
                            code: 'mpesa',
                            configured: true,
                            available: false,
                        },
                        {
                            code: 'card',
                            configured: true,
                            available: false,
                        },
                    ],
                });

            case '/admin/payments/online/operations':
                return success({
                    intents: [
                        {
                            provider: 'paystack',
                            mode: 'sandbox',
                            status: 'pending',
                            count: '3',
                        },
                    ],
                    inbox: [],
                });

            case '/admin/payments':
                return page([financialPayment]);

            default:
                throw new Error(
                    'Unexpected administrator endpoint.'
                );
        }
    },
});

await assert.rejects(() =>
    adminApi.getReadiness(controller.signal)
);

assert.equal(administratorCalls, 0);

// Synthetic authorization used only by the fake request function.
administratorAuthorized = true;

const adminWorkspace =
    await loadAdminPaymentWorkspace(
        adminApi,
        controller.signal,
        1
    );

assert.equal(adminWorkspace.sections.length, 5);
assert.equal(administratorCalls, 3);

assert.equal(
    adminWorkspace.sections[2].rows[0][3],
    '3'
);

administratorAuthorized = false;

await assert.rejects(() =>
    adminApi.getOperations(controller.signal)
);

assert.equal(administratorCalls, 3);

assert.equal(
    normalizeInvoice(invoice).outstandingMinor,
    40000
);

assert.equal(
    moneyMinor('100.0000'),
    10000
);

assert.throws(() =>
    moneyMinor('100.0001')
);

assert.throws(() =>
    normalizeInvoice({
        ...invoice,
        outstandingAmount: '900.0000',
    })
);

console.log('CUSTOMER_API_NAMESPACE_VERIFIED=true');
console.log('CUSTOMER_WORKSPACE_INTEGRATION_VERIFIED=true');
console.log('PREVIEW_SESSION_ISOLATION_VERIFIED=true');
console.log('ADMIN_API_NAMESPACE_VERIFIED=true');
console.log('ADMIN_AUTHORIZATION_REQUIRED=true');
console.log('REVOKED_AUTHORIZATION_REJECTED=true');
console.log('ADMIN_WORKSPACE_INTEGRATION_VERIFIED=true');
console.log('REQUEST_CANCELLATION_SIGNAL_PROPAGATED=true');
console.log('FINANCIAL_DECIMAL_PRECISION_VERIFIED=true');

console.log('CONSOLIDATED_PAYMENT_ACCEPTANCE_CONTRACT_VERIFIED=true');