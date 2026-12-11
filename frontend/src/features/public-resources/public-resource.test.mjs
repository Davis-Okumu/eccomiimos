import assert from 'node:assert/strict';

import {
    publicReadPath,
    normalizePublicResponse,
    createPublicReader,
} from './public-resource.contract.mjs';

assert.equal(
    publicReadPath('construction'),
    '/public/services',
);

assert.equal(
    publicReadPath('properties', 'test-property'),
    '/public/properties/test-property',
);

for (const value of [
    '../admin',
    'https://example.test',
    '%2e%2e',
    'property?secret=test',
]) {
    assert.throws(() =>
        publicReadPath('properties', value),
    );
}

assert.throws(() => publicReadPath('unknown'));

console.log('PUBLIC_ENDPOINT_ALLOWLIST_VERIFIED=true');

const envelope = {
    success: true,
    data: [{
        title: 'Test property',
        slug: 'test-property',
        askingPrice: '123456789012345678.99',
        storagePath: 'private',
        internalId: 1,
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

const result = normalizePublicResponse(
    envelope,
    'properties',
);

assert.equal(
    result.records[0].askingPrice,
    '123456789012345678.99',
);

assert.equal(result.records[0].internalId, undefined);
assert.equal(result.records[0].storagePath, undefined);

console.log('PUBLIC_RESPONSE_PROJECTION_VERIFIED=true');

let calls = 0;

const disabled = createPublicReader({
    enabled: () => false,
    request: async () => {
        calls++;
        return envelope;
    },
});

await assert.rejects(
    disabled({ key: 'properties' }),
);

assert.equal(calls, 0);

const reader = createPublicReader({
    enabled: () => true,

    request: async options => {
        calls++;

        assert.equal(
            options.path,
            '/public/properties',
        );

        return envelope;
    },
});

await reader({ key: 'properties' });

assert.equal(calls, 1);

console.log('DISABLED_PUBLIC_INTEGRATION_VERIFIED=true');
console.log('OFFLINE_PUBLIC_RESOURCE_CONTRACTS_VERIFIED=true');