import assert from 'node:assert/strict';

import {
    createSpecializedOperations,
} from './specialized.contract.mjs';

const id = '12345678-1234-4234-8234-123456789012';
const unitId = '87654321-4321-4321-8321-210987654321';

let enabled = true;
let calls = [];
let changeSession = false;

function fixture(actor) {
    return {
        status: 'authenticated',
        isAuthenticated: true,
        actor: {
            actorType: actor,
            actorPublicId: id,
        },
        sessionPublicId: unitId,
        permissions: [],
    };
}

function createFixture(actor) {
    let session = fixture(actor);

    const operations = createSpecializedOperations({
        actor,
        enabled: () => enabled,
        getSession: () => session,

        async request(options) {
            calls.push(options);

            if (changeSession) {
                session = {
                    ...session,
                    sessionPublicId: id,
                };
            }

            return {
                success: true,
                data: [],
            };
        },
    });

    return operations;
}

const client = createFixture('client');
const admin = createFixture('admin');

await client.listPropertyFavourites();

assert.equal(
    calls.at(-1).path,
    '/client/properties/favourites',
);

await client.addPropertyFavourite(id);

assert.equal(calls.at(-1).method, 'PUT');

assert.equal(
    calls.at(-1).path,
    `/client/properties/favourites/${id}`,
);

await client.removePropertyFavourite(id);

assert.equal(calls.at(-1).method, 'DELETE');

await client.getPropertyFavourite(id);

assert.equal(calls.at(-1).method, 'GET');

await client.listPropertySavedSearches();

assert.equal(
    calls.at(-1).path,
    '/client/properties/saved-searches',
);

await client.getPropertySavedSearch(id);

assert.equal(
    calls.at(-1).path,
    `/client/properties/saved-searches/${id}`,
);

await client.getPropertySavedSearchResults(id, 2);

assert.deepEqual(
    calls.at(-1).params,
    { page: 2, limit: 20 },
);

await client.deletePropertySavedSearch(id);

assert.equal(calls.at(-1).method, 'DELETE');

await admin.listAdminProperties();

assert.equal(
    calls.at(-1).path,
    '/admin/properties',
);

await admin.getAdminProperty(id);

assert.equal(
    calls.at(-1).path,
    `/admin/properties/${id}`,
);

for (const [method, suffix] of [
    ['getAdminPropertyAmenities', 'amenities'],
    ['getAdminPropertyFeatures', 'features'],
    ['getAdminPropertyMedia', 'media'],
    ['getAdminPropertyPriceHistory', 'price-history'],
]) {
    await admin[method](id);

    assert.equal(
        calls.at(-1).path,
        `/admin/properties/${id}/${suffix}`,
    );
}

await admin.listAdminPropertyUnits(id, 3);

assert.deepEqual(
    calls.at(-1).params,
    { page: 3, limit: 20 },
);

await admin.getAdminPropertyUnit(id, unitId);

assert.equal(
    calls.at(-1).path,
    `/admin/properties/${id}/units/${unitId}`,
);

await admin.getAdminPropertyUnitPriceHistory(id, unitId);

assert.equal(
    calls.at(-1).path,
    `/admin/properties/${id}/units/${unitId}/price-history`,
);

await admin.listAdminPropertyFeatureDefinitions();

assert.equal(
    calls.at(-1).path,
    '/admin/properties/feature-definitions',
);

await admin.getAdminPropertyFavouriteMetrics(id);

assert.equal(
    calls.at(-1).path,
    `/admin/properties/${id}/reporting/favourites`,
);

await admin.getAdminSavedSearchMetrics();

assert.equal(
    calls.at(-1).path,
    '/admin/properties/reporting/saved-searches',
);

const baseline = calls.length;

await assert.rejects(
    client.getAdminProperty(id),
);

await assert.rejects(
    admin.addPropertyFavourite(id),
);

for (const invalid of [
    null,
    '',
    '../properties',
    'https://example.com',
    '00000000-0000-0000-0000-000000000000',
]) {
    await assert.rejects(
        client.addPropertyFavourite(invalid),
    );
}

for (const invalid of [
    0,
    -1,
    1.5,
    10001,
    '1',
]) {
    await assert.rejects(
        admin.listAdminProperties(invalid),
    );
}

enabled = false;

await assert.rejects(
    client.listPropertyFavourites(),
);

enabled = true;

const controller = new AbortController();
controller.abort();

await assert.rejects(
    client.listPropertyFavourites(controller.signal),
);

assert.equal(calls.length, baseline);

changeSession = true;

await assert.rejects(
    client.listPropertyFavourites(),
);

console.log('PROPERTY_ENDPOINTS_VERIFIED=true');
console.log('ACTOR_ISOLATION_VERIFIED=true');
console.log('IDENTIFIER_VALIDATION_VERIFIED=true');
console.log('PAGINATION_VALIDATION_VERIFIED=true');
console.log('DISABLED_INTEGRATION_VERIFIED=true');
console.log('STALE_SESSION_PROTECTION_VERIFIED=true');
console.log('OFFLINE_PROPERTY_OPERATIONS_VERIFIED=true');