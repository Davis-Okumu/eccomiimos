import assert from 'node:assert/strict';

import {
    createDocumentApi,
} from './document-api.contract.js';

import {
    createDocumentPreview,
    mutateDocumentPreview,
} from './document-preview.js';

const id =
    '11111111-1111-4111-8111-111111111111';

const targetId =
    '22222222-2222-4222-8222-222222222222';

const calls = [];
let authorized = true;

const admin = createDocumentApi({
    role: 'admin',

    isAuthorized: () => authorized,

    async request(options) {
        calls.push(options);

        return {
            success: true,
            data: {
                documentPublicId: id,
                targetPublicId: targetId,
                type: 'project',
                linked: true,
                changed: true,
                accessGranted: false,
                rowVersion: '2',
            },
        };
    },
});

const linked = await admin.modifyRelationship(
    id,
    {
        type: 'project',
        operation: 'link',
        targetPublicId: targetId,
        expectedRowVersion: '1',
    },
);

assert.equal(
    calls[0].path,
    `/admin/documents/${id}/relationships`,
);

assert.equal(calls[0].method, 'POST');
assert.equal(linked.accessGranted, false);

console.log('ADMIN_RELATIONSHIP_API_VERIFIED=true');

const client = createDocumentApi({
    role: 'client',
    isAuthorized: () => true,

    request() {
        throw new Error(
            'Unexpected customer relationship request.',
        );
    },
});

await assert.rejects(
    client.modifyRelationship(id, {
        type: 'project',
        operation: 'link',
        targetPublicId: targetId,
        expectedRowVersion: '1',
    }),
    /unavailable/i,
);

console.log('CUSTOMER_RELATIONSHIP_MUTATION_BLOCKED=true');

authorized = false;

await assert.rejects(
    admin.modifyRelationship(id, {
        type: 'project',
        operation: 'link',
        targetPublicId: targetId,
        expectedRowVersion: '1',
    }),
);

assert.equal(calls.length, 1);

console.log('REVOKED_AUTHORIZATION_BLOCKED=true');

const samples = createDocumentPreview();

const sample = samples.find(
    item => !item.evidenceProtected,
);

const input = {
    type: 'property',
    target: 'Example residential property',
};

const updated = mutateDocumentPreview(
    sample,
    'link',
    input,
);

assert.equal(
    updated.relationships.length,
    1,
);

assert.deepEqual(
    updated.grants,
    sample.grants,
);

assert.equal(
    mutateDocumentPreview(
        updated,
        'link',
        input,
    ).relationships.length,
    1,
);

assert.equal(
    mutateDocumentPreview(
        updated,
        'unlink',
        input,
    ).relationships.length,
    0,
);

assert.throws(
    () => mutateDocumentPreview(
        samples.find(
            item => item.evidenceProtected,
        ),
        'link',
        input,
    ),
);

console.log('PREVIEW_RELATIONSHIPS_VERIFIED=true');
console.log('LINKING_DOES_NOT_GRANT_ACCESS=true');
console.log('OFFLINE_DOCUMENT_RELATIONSHIP_CONTRACTS_PASSED=true');
