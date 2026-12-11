import assert from 'node:assert/strict';

import {
    verifiedSession,
    dashboardAllowed,
    canRead,
    dashboardSessionKey,
    normalizeDashboard,
    formatExactMoney,
    exactDecimal,
    createDashboardReader,
} from './dashboard.contract.mjs';

const permission = (
    resource,
    accessScope = 'own',
    action = 'read',
) => ({
    resource,
    action,
    accessScope,
});

const client = {
    status: 'authenticated',
    isAuthenticated: true,
    actor: {
        actorType: 'client',
        actorPublicId: 'test-client',
    },
    sessionPublicId: 'test-session',
    permissions: [
        permission('invoices'),
        permission('payments'),
        permission('appointments'),
        permission('documents'),
        permission('properties', 'all'),
    ],
};

const admin = {
    ...client,
    actor: {
        actorType: 'admin',
        actorPublicId: 'test-admin',
    },
    permissions: [
        permission('dashboard', 'all'),
        permission('properties', 'all'),
        permission('invoices', 'all'),
        permission('payments', 'own'),
        permission('appointments', 'all', 'create'),
    ],
};

const envelope = {
    success: true,
    data: {
        generatedAt: '2026-01-01T00:00:00.000Z',

        counters: {
            invoices: {
                total: 2,
                byStatus: {
                    paid: 1,
                    issued: 1,
                },
            },
            properties: {
                total: 4,
                byStatus: {
                    published: 4,
                },
            },
            payments: {
                total: 1,
                byStatus: {
                    completed: 1,
                },
            },
        },

        recent: {
            appointments: [
                {
                    publicId: 'test-appointment',
                    reference: 'APT-TEST',
                    status: 'confirmed',
                    startsAt: '2026-01-01T09:00:00.000Z',
                    internalSecret: 'not-for-display',
                },
            ],
        },

        finance: {
            invoices: [
                {
                    currency: 'KES',
                    invoiceCount: '2',
                    invoicedAmount: '123456789012345678.99',
                    paidAmount: '100.00',
                    outstandingAmount: '123456789012345578.99',
                },
            ],
            payments: [
                {
                    currency: 'KES',
                    paymentCount: '1',
                    recordedAmount: '100.00',
                },
            ],
        },
    },
};

assert.equal(verifiedSession(client, 'client'), true);
assert.equal(verifiedSession(client, 'admin'), false);
assert.equal(dashboardAllowed(client, 'client'), true);
assert.equal(dashboardAllowed(admin, 'admin'), true);

assert.equal(
    dashboardAllowed({
        ...client,
        status: 'restricted',
    }, 'client'),
    false,
);

assert.equal(
    dashboardAllowed({
        ...admin,
        permissions: [],
    }, 'admin'),
    false,
);

console.log('VERIFIED_DASHBOARD_SESSION_REQUIRED=true');

assert.equal(canRead(client, 'client', 'properties'), false);
assert.equal(canRead(admin, 'admin', 'properties'), true);
assert.equal(canRead(admin, 'admin', 'payments'), false);
assert.equal(canRead(admin, 'admin', 'appointments'), false);

const customerData = normalizeDashboard(
    envelope,
    client,
    'client',
);

const administratorData = normalizeDashboard(
    envelope,
    admin,
    'admin',
);

assert.equal(customerData.counters.properties, undefined);
assert.equal(administratorData.counters.payments, undefined);
assert.equal(administratorData.finance.payments, undefined);
assert.equal(administratorData.recent.appointments, undefined);

assert.equal(
    customerData.recent.appointments[0].internalSecret,
    undefined,
);

assert.equal(customerData.counters.invoices.total, 2);
assert.equal(administratorData.counters.properties.total, 4);

console.log('EXACT_PERMISSION_SCOPE_VERIFIED=true');
console.log('CUSTOMER_RECORD_SCOPE_VERIFIED=true');
console.log('UNAUTHORIZED_RESPONSE_FIELDS_EXCLUDED=true');

assert.equal(
    formatExactMoney(
        'KES',
        '123456789012345678.99',
    ),
    'KES 123,456,789,012,345,678.99',
);

assert.equal(
    customerData.finance.invoices[0].invoiceCount,
    2,
);

assert.throws(() => exactDecimal(12.5));
assert.throws(() => exactDecimal('1e9'));
assert.throws(() => exactDecimal('-100'));
assert.throws(() => exactDecimal('NaN'));

console.log('EXACT_FINANCIAL_DECIMAL_VERIFIED=true');

assert.throws(() => normalizeDashboard(
    { success: false },
    client,
    'client',
));

const invalidCounter = structuredClone(envelope);
invalidCounter.data.counters.invoices.total = 999;

assert.throws(() => normalizeDashboard(
    invalidCounter,
    client,
    'client',
));

const invalidFinance = structuredClone(envelope);
invalidFinance.data.finance.invoices[0].paidAmount = 10;

assert.throws(() => normalizeDashboard(
    invalidFinance,
    client,
    'client',
));

console.log('INVALID_DASHBOARD_RESPONSES_REJECTED=true');

assert.notEqual(
    dashboardSessionKey(client, 'client'),
    dashboardSessionKey({
        ...client,
        sessionPublicId: 'new-session',
    }, 'client'),
);

assert.notEqual(
    dashboardSessionKey(client, 'client'),
    dashboardSessionKey({
        ...client,
        permissions: [],
    }, 'client'),
);

assert.equal(
    dashboardSessionKey({
        ...client,
        status: 'anonymous',
    }, 'client'),
    null,
);

console.log('SESSION_AND_PERMISSION_CACHE_ISOLATION_VERIFIED=true');

let calls = 0;

const disabled = createDashboardReader({
    actorType: 'client',
    enabled: () => false,

    request: async () => {
        calls++;
        return envelope;
    },
});

await assert.rejects(disabled(client));
assert.equal(calls, 0);

console.log('DISABLED_DASHBOARD_MAKES_NO_REQUESTS=true');

const reader = createDashboardReader({
    actorType: 'client',
    enabled: () => true,

    request: async path => {
        calls++;
        assert.equal(path, '/client/dashboard');
        return envelope;
    },
});

await assert.rejects(reader(admin));
assert.equal(calls, 0);

const readResult = await reader(client);

assert.equal(readResult.counters.invoices.total, 2);
assert.equal(calls, 1);

const adminReader = createDashboardReader({
    actorType: 'admin',
    enabled: () => true,

    request: async path => {
        calls++;
        assert.equal(path, '/admin/dashboard');
        return envelope;
    },
});

await adminReader(admin);
assert.equal(calls, 2);

console.log('DASHBOARD_ENDPOINT_NAMESPACES_VERIFIED=true');

const controller = new AbortController();

const interrupted = createDashboardReader({
    actorType: 'client',
    enabled: () => true,

    request: async () => {
        controller.abort();
        return envelope;
    },
});

await assert.rejects(
    interrupted(client, controller.signal),
);

console.log('INTERRUPTED_RESPONSE_DISCARDED=true');
console.log('OFFLINE_DASHBOARD_CONTRACTS_VERIFIED=true');