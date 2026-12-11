import assert from 'node:assert/strict';

import {
    normalizeProfileUpdate,
    normalizeNotificationPage,
    createSpecializedOperations,
} from './specialized.contract.mjs';

const id = '12345678-1234-1234-1234-123456789abc';

assert.deepEqual(
    normalizeProfileUpdate({
        firstName: ' Test ',
        phone: null,
    }),
    {
        firstName: 'Test',
        phone: null,
    },
);

for (const invalid of [
    { email: 'unexpected@example.test' },
    { status: 'active' },
    { role: 'admin' },
    { password: 'unexpected' },
    { firstName: '' },
    {},
]) {
    assert.throws(() => normalizeProfileUpdate(invalid));
}

console.log('PROFILE_FIELD_ALLOWLIST_VERIFIED=true');

const envelope = {
    success: true,
    data: [{
        publicId: id,
        title: 'Test notification',
        body: 'Test body',
        readAt: null,
        internalId: 77,
        targetPath: 'https://example.test',
    }],
    metadata: {
        pagination: {
            limit: 20,
            hasMore: true,
            nextCursor: id,
        },
    },
};

const parsed = normalizeNotificationPage(envelope);

assert.equal(parsed.records.length, 1);
assert.equal(parsed.nextCursor, id);
assert.equal(parsed.records[0].internalId, undefined);
assert.equal(parsed.records[0].targetPath, undefined);

assert.throws(() => normalizeNotificationPage({
    ...envelope,
    metadata: {
        pagination: {
            hasMore: true,
            nextCursor: 'invalid',
        },
    },
}));

console.log('NOTIFICATION_CURSOR_CONTRACT_VERIFIED=true');

let session = {
    status: 'authenticated',
    isAuthenticated: true,

    actor: {
        actorType: 'client',
        actorPublicId: id,
    },

    sessionPublicId: id,
    permissions: [],
};

let calls = 0;

const operations = createSpecializedOperations({
    actor: 'client',
    enabled: () => true,
    getSession: () => session,

    async request(options) {
        calls++;

        if (options.method === 'GET') {
            assert.equal(options.path, '/client/notifications');
            assert.equal(options.params.page, undefined);
            assert.equal(options.params.limit, 20);
            return envelope;
        }

        if (options.path === '/client/clients') {
            assert.equal(options.method, 'PATCH');
            assert.deepEqual(options.data, {
                firstName: 'Test',
            });
        }

        return { success: true };
    },
});

await operations.listNotifications();
await operations.markNotificationRead(id);
await operations.markAllNotificationsRead();

await operations.updateProfile({
    firstName: 'Test',
});

assert.equal(calls, 4);

await assert.rejects(
    operations.markNotificationRead('../invalid'),
);

await assert.rejects(
    operations.updateProfile({ role: 'admin' }),
);

assert.equal(calls, 4);

console.log('FIXED_SPECIALIZED_OPERATION_PATHS_VERIFIED=true');

session = {
    ...session,
    status: 'restricted',
};

await assert.rejects(
    operations.listNotifications(),
);

assert.equal(calls, 4);

console.log('RESTRICTED_SESSION_OPERATIONS_BLOCKED=true');

const disabled = createSpecializedOperations({
    actor: 'client',
    enabled: () => false,
    getSession: () => session,
    request: async () => {
        calls++;
        return envelope;
    },
});

await assert.rejects(disabled.listNotifications());

assert.equal(calls, 4);

console.log('DISABLED_OPERATIONS_MAKE_NO_REQUESTS=true');

const {
    validDescriptor: checkScopedContentDescriptor,
} = await import('./resource.contract.mjs');

const testimonialFieldDescriptor = {
    actor: 'admin',
    key: 'testimonials',
    label: 'Testimonials',
    path: '/testimonials',
    module: 'testimonials',
    permission: 'testimonials',
    endpoint: '/admin/testimonials',
    personal: false,
    kind: 'list',
    fields: [
        'displayName',
        'display_name',
        'display_title',
        'status',
    ],
};

assert.equal(
    checkScopedContentDescriptor(
        testimonialFieldDescriptor,
        'admin',
    ),
    true,
);

console.log('TESTIMONIAL_DATABASE_FIELDS_VERIFIED=true');

const pageFieldDescriptor = {
    actor: 'admin',
    key: 'pages',
    label: 'Pages',
    path: '/pages',
    module: 'pages',
    permission: 'pages',
    endpoint: '/admin/pages',
    personal: false,
    kind: 'list',
    fields: [
        'title',
        'slug',
        'page_type',
        'status',
    ],
};

assert.equal(
    checkScopedContentDescriptor(
        pageFieldDescriptor,
        'admin',
    ),
    true,
);

console.log('PAGE_DATABASE_FIELD_VERIFIED=true');

for (const field of [
    'password_hash',
    'private_key',
    'storage_path',
    'csrf_token',
    'session_id',
    'arbitrary_field',
    '__proto__',
    'constructor',
    'prototype',
    'passwordHash',
    'secret',
    'credentials',
]) {
    assert.equal(
        checkScopedContentDescriptor(
            {
                ...testimonialFieldDescriptor,
                fields: [field],
            },
            'admin',
        ),
        false,
        `Unexpected field accepted: ${field}`,
    );
}

console.log('SENSITIVE_FIELDS_REMAIN_BLOCKED=true');

assert.equal(
    checkScopedContentDescriptor(
        {
            ...testimonialFieldDescriptor,
            endpoint: '/admin/invoices',
        },
        'admin',
    ),
    false,
);

assert.equal(
    checkScopedContentDescriptor(
        {
            ...testimonialFieldDescriptor,
            key: 'payments',
        },
        'admin',
    ),
    false,
);

assert.equal(
    checkScopedContentDescriptor(
        {
            ...testimonialFieldDescriptor,
            permission: 'payments',
        },
        'admin',
    ),
    false,
);

assert.equal(
    checkScopedContentDescriptor(
        {
            ...testimonialFieldDescriptor,
            actor: 'client',
            endpoint: '/client/testimonials',
        },
        'client',
    ),
    false,
);

assert.equal(
    checkScopedContentDescriptor(
        {
            ...pageFieldDescriptor,
            fields: ['display_name'],
        },
        'admin',
    ),
    false,
);

assert.equal(
    checkScopedContentDescriptor(
        {
            ...testimonialFieldDescriptor,
            fields: ['page_type'],
        },
        'admin',
    ),
    false,
);

console.log('CONTENT_FIELD_EXCEPTIONS_SCOPED=true');

const {
    resourceCatalogue: scopedFieldCatalogue,
} = await import('./resource.catalogue.js');

for (const entry of scopedFieldCatalogue) {
    assert.equal(
        checkScopedContentDescriptor(
            entry,
            entry.actor,
        ),
        true,
        `Invalid generated resource: ${entry.key}`,
    );
}

console.log('ALL_GENERATED_RESOURCE_DESCRIPTORS_VERIFIED=true');

console.log('OFFLINE_SPECIALIZED_OPERATIONS_VERIFIED=true');