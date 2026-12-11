import assert from 'node:assert/strict';

import {
    validDescriptor,
    canAccessResource,
    normalizeResourceResponse,
    createResourceReader,
    resourceSessionKey,
} from './resource.contract.mjs';

import {
    resourceCatalogue,
} from './resource.catalogue.js';

const descriptor = {
    actor: 'client',
    key: 'invoices',
    label: 'Invoices',
    module: 'invoices',
    permission: 'invoices',
    endpoint: '/client/invoices',
    path: '/account/invoices',
    fields: [
        'reference',
        'currency',
        'totalAmount',
        'status',
    ],
    kind: 'list',
    personal: false,
};

const client = {
    status: 'authenticated',
    isAuthenticated: true,

    actor: {
        actorType: 'client',
        actorPublicId: 'test-customer',
    },

    sessionPublicId: 'test-session',

    permissions: [{
        resource: 'invoices',
        action: 'read',
        accessScope: 'own',
    }],
};

assert.equal(
    validDescriptor(descriptor, 'client'),
    true,
);

for (const invalid of [
    '//external.example',
    'https://external.example',
    '/admin/invoices',
    '/client/invoices/../clients',
    '/client/invoices?limit=100',
]) {
    assert.equal(
        validDescriptor({
            ...descriptor,
            endpoint: invalid,
        }, 'client'),
        false,
    );
}

console.log('FIXED_RESOURCE_NAMESPACE_VERIFIED=true');

assert.equal(
    canAccessResource(
        descriptor,
        client,
        'client',
    ),
    true,
);

assert.equal(
    canAccessResource(
        descriptor,
        {
            ...client,
            permissions: [],
        },
        'client',
    ),
    false,
);

assert.equal(
    canAccessResource(
        descriptor,
        {
            ...client,
            status: 'restricted',
        },
        'client',
    ),
    false,
);

assert.equal(
    canAccessResource(
        descriptor,
        {
            ...client,
            permissions: [{
                resource: 'invoices',
                action: 'read',
                accessScope: 'all',
            }],
        },
        'client',
    ),
    false,
);

assert.equal(
    canAccessResource(
        descriptor,
        {
            ...client,
            actor: {
                actorType: 'admin',
                actorPublicId: 'test-admin',
            },
        },
        'client',
    ),
    false,
);

console.log('EXACT_RESOURCE_PERMISSION_SCOPE_VERIFIED=true');

const personal = {
    ...descriptor,
    key: 'profile',
    endpoint: '/client/clients',
    kind: 'single',
    personal: true,
    fields: ['firstName'],
};

assert.equal(
    canAccessResource(
        personal,
        {
            ...client,
            permissions: [],
        },
        'client',
    ),
    true,
);

assert.equal(
    canAccessResource(
        {
            ...personal,
            endpoint: '/client/invoices',
        },
        client,
        'client',
    ),
    false,
);

console.log('PERSONAL_RESOURCE_EXCEPTIONS_RESTRICTED=true');

const envelope = {
    success: true,
    data: [{
        publicId: 'test-invoice',
        reference: 'INV-TEST',
        currency: 'KES',
        totalAmount: '123456789012345678.99',
        status: 'issued',
        passwordHash: 'not-allowed',
        internalId: 99,
        privateKey: 'not-allowed',
    }],
    metadata: {
        pagination: {
            page: 1,
            limit: 20,
            total: 1,
            totalPages: 1,
        },
    },
};

const result = normalizeResourceResponse(
    envelope,
    descriptor,
);

assert.equal(
    result.records[0].totalAmount,
    '123456789012345678.99',
);

assert.equal(
    result.records[0].passwordHash,
    undefined,
);

assert.equal(
    result.records[0].privateKey,
    undefined,
);

assert.equal(
    result.records[0].internalId,
    undefined,
);

assert.equal(
    result.pagination.total,
    1,
);

console.log('RESOURCE_FIELD_ALLOWLIST_VERIFIED=true');
console.log('EXACT_DATABASE_DECIMAL_PRESERVED=true');
console.log('PAGINATION_CONTRACT_VERIFIED=true');

assert.throws(() =>
    normalizeResourceResponse(
        { success: false },
        descriptor,
    ),
);

assert.throws(() =>
    normalizeResourceResponse(
        envelope,
        descriptor,
        2,
    ),
);

assert.throws(() =>
    normalizeResourceResponse(
        {
            success: true,
            data: Array.from(
                { length: 101 },
                () => ({}),
            ),
        },
        descriptor,
    ),
);

console.log('INVALID_RESOURCE_RESPONSE_REJECTED=true');

let calls = 0;

const disabled = createResourceReader({
    actor: 'client',
    catalogue: [descriptor],
    enabled: () => false,

    request: async () => {
        calls++;
        return envelope;
    },
});

await assert.rejects(
    disabled({
        key: 'invoices',
        session: client,
    }),
);

assert.equal(calls, 0);

console.log('DISABLED_INTEGRATION_MAKES_NO_REQUESTS=true');

const reader = createResourceReader({
    actor: 'client',
    catalogue: [descriptor],
    enabled: () => true,

    request: async input => {
        calls++;

        assert.equal(
            input.endpoint,
            '/client/invoices',
        );

        assert.deepEqual(
            input.params,
            { page: 1, limit: 20 },
        );

        return envelope;
    },
});

await assert.rejects(
    reader({
        key: 'unregistered-resource',
        session: client,
    }),
);

await assert.rejects(
    reader({
        key: 'invoices',
        session: {
            ...client,
            permissions: [],
        },
    }),
);

assert.equal(calls, 0);

await reader({
    key: 'invoices',
    session: client,
});

assert.equal(calls, 1);

console.log('UNREGISTERED_RESOURCE_REQUEST_BLOCKED=true');

const controller = new AbortController();

const interrupted = createResourceReader({
    actor: 'client',
    catalogue: [descriptor],
    enabled: () => true,

    request: async () => {
        controller.abort();
        return envelope;
    },
});

await assert.rejects(
    interrupted({
        key: 'invoices',
        session: client,
        signal: controller.signal,
    }),
);

console.log('STALE_RESOURCE_RESPONSE_REJECTED=true');

assert.notEqual(
    resourceSessionKey(
        client,
        descriptor,
        'client',
    ),

    resourceSessionKey(
        {
            ...client,
            sessionPublicId: 'different-session',
        },
        descriptor,
        'client',
    ),
);

console.log('RESOURCE_SESSION_ISOLATION_VERIFIED=true');

assert.ok(resourceCatalogue.length > 0);

const actor = resourceCatalogue[0].actor;

const keys = new Set();

for (const item of resourceCatalogue) {
    assert.equal(
        validDescriptor(item, actor),
        true,
    );

    assert.equal(keys.has(item.key), false);
    keys.add(item.key);
}

console.log('GENERATED_RESOURCE_CATALOGUE_VERIFIED=true');
console.log('OFFLINE_RESOURCE_CONTRACTS_VERIFIED=true');