import assert from 'node:assert/strict';

import {
    relationshipDefinition,
    assertRelationshipAllowed,
    DOCUMENT_RELATIONSHIP_TYPES,
} from './document-relationship.policy.js';

assert.equal(
    DOCUMENT_RELATIONSHIP_TYPES.length,
    4,
);

for (const invalidType of [
    'clients',
    'payments',
    '__proto__',
    'constructor',
    'property; DROP TABLE documents',
]) {
    assert.throws(
        () => relationshipDefinition(invalidType),
    );
}

console.log('RELATIONSHIP_ALLOWLIST_VERIFIED=true');

const document = {
    id: '1',
    clientId: '20',
    propertyId: null,
    projectId: null,
    contractId: null,
    status: 'active',
    archivedAt: null,
    visibility: 'private',
};

const target = {
    id: '100',
    clientId: '20',
};

for (const type of DOCUMENT_RELATIONSHIP_TYPES) {
    assert.equal(
        assertRelationshipAllowed({
            type,
            document,
            target,
            operation: 'link',
            evidenceProtected: false,
        }),
        true,
    );
}

console.log('SUPPORTED_RELATIONSHIPS_VERIFIED=true');

for (const type of [
    'project',
    'contract',
    'invoice',
]) {
    for (const clientId of [
        '99',
        null,
    ]) {
        assert.throws(
            () => assertRelationshipAllowed({
                type,
                document,
                target: {
                    ...target,
                    clientId,
                },
                operation: 'link',
                evidenceProtected: false,
            }),
        );
    }

    assert.throws(
        () => assertRelationshipAllowed({
            type,
            document: {
                ...document,
                clientId: null,
            },
            target,
            operation: 'link',
            evidenceProtected: false,
        }),
    );
}

console.log('CROSS_CUSTOMER_RELATIONSHIPS_BLOCKED=true');

for (const operation of ['link', 'unlink']) {
    for (const evidenceProtected of [
        true,
        undefined,
        null,
    ]) {
        assert.throws(
            () => assertRelationshipAllowed({
                type: 'project',
                document,
                target,
                operation,
                evidenceProtected,
            }),
        );
    }
}

console.log('COMMERCIAL_EVIDENCE_PROTECTED=true');

assert.throws(
    () => assertRelationshipAllowed({
        type: 'property',
        document: {
            ...document,
            propertyId: '101',
        },
        target,
        operation: 'link',
        evidenceProtected: false,
    }),
);

console.log('CONFLICTING_PRIMARY_LINK_BLOCKED=true');

assert.throws(
    () => assertRelationshipAllowed({
        type: 'property',
        document: {
            ...document,
            propertyId: target.id,
        },
        target,
        operation: 'unlink',
        evidenceProtected: false,
    }),
);

console.log('PRIMARY_RELATIONSHIP_REMOVAL_BLOCKED=true');

for (const modified of [
    { status: 'archived' },
    { visibility: 'public' },
    { archivedAt: '2026-01-01' },
]) {
    assert.throws(
        () => assertRelationshipAllowed({
            type: 'property',
            document: {
                ...document,
                ...modified,
            },
            target,
            operation: 'link',
            evidenceProtected: false,
        }),
    );
}

console.log('INVALID_DOCUMENT_STATE_BLOCKED=true');
console.log('OFFLINE_RELATIONSHIP_POLICY_VERIFIED=true');
