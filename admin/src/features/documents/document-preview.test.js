import assert from 'node:assert/strict';

import {
    createDocumentPreview,
    mutateDocumentPreview,
} from './document-preview.js';

const records = createDocumentPreview();

const document = records.find(
    item => item.id === 'sample-agreement',
);

const protectedDocument = records.find(
    item => item.evidenceProtected,
);

const shared = mutateDocumentPreview(
    document,
    'grant',
    {
        client: 'Example customer A',
        canDownload: true,
    },
);

assert.equal(shared.grants.length, 1);
assert.equal(document.grants.length, 0);

const replacement = mutateDocumentPreview(
    shared,
    'replace',
    { notes: 'Synthetic replacement' },
);

assert.equal(replacement.versionNumber, 2);
assert.equal(replacement.versions.length, 2);
assert.equal(replacement.grants[0].revoked, true);

console.log('PREVIEW_VERSION_HISTORY_VERIFIED=true');
console.log('REPLACEMENT_ACCESS_REVOCATION_VERIFIED=true');

for (const operation of [
    'edit',
    'replace',
    'archive',
]) {
    assert.throws(
        () => mutateDocumentPreview(
            protectedDocument,
            operation,
        ),
    );
}

console.log('PREVIEW_EVIDENCE_PROTECTION_VERIFIED=true');

const archived = mutateDocumentPreview(
    shared,
    'archive',
);

assert.equal(archived.status, 'archived');
assert.equal(archived.grants[0].revoked, true);

assert.throws(
    () => mutateDocumentPreview(
        archived,
        'replace',
    ),
);

console.log('PREVIEW_ARCHIVAL_VERIFIED=true');
console.log('OFFLINE_DOCUMENT_PREVIEW_CONTRACTS_VERIFIED=true');
