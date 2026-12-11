import assert from 'node:assert/strict';

import path from 'node:path';

import {
    tmpdir,
} from 'node:os';

import {
    randomUUID,
} from 'node:crypto';

import {
    mkdtemp,
    rm,
    writeFile,
} from 'node:fs/promises';

import {
    assertDocumentStorageKey,
    normalizeDocumentSize,
    assertDocumentPdf,
    normalizeDocumentRowVersion,
    assertCurrentDocumentVersion,
    assertDocumentMutationAllowed,
    nextDocumentVersion,
} from './document-lifecycle.policy.js';

import {
    createPrivateDocumentStorage,
} from './document-private-storage.js';

const key = `${randomUUID()}.pdf`;

assert.equal(
    assertDocumentStorageKey(key),
    key,
);

for (const invalidKey of [
    '../example.pdf',
    '..\\example.pdf',
    '/example.pdf',
    'C:\\example.pdf',
    'example.exe',
    'example.pdf',
]) {
    assert.throws(
        () => assertDocumentStorageKey(invalidKey),
    );
}

console.log('STORAGE_KEY_VALIDATION_VERIFIED=true');

assert.equal(
    normalizeDocumentSize('100'),
    100,
);

for (const invalidSize of [
    0,
    -1,
    1.5,
    '1e3',
    '',
    100000000,
]) {
    assert.throws(
        () => normalizeDocumentSize(invalidSize),
    );
}

console.log('BOUNDED_DOCUMENT_SIZE_VERIFIED=true');

const buffer = Buffer.from(
    '%PDF-1.4\nSynthetic offline fixture\n%%EOF',
);

const file = {
    originalName: 'fixture.pdf',
    mimeType: 'application/pdf',
    buffer,
};

assert.equal(
    assertDocumentPdf(file),
    file,
);

assert.throws(
    () => assertDocumentPdf({
        ...file,
        buffer: Buffer.from('NOT A PDF'),
    }),
);

assert.throws(
    () => assertDocumentPdf({
        ...file,
        originalName: '../unsafe.pdf',
    }),
);

assert.throws(
    () => assertDocumentPdf({
        ...file,
        mimeType: 'image/png',
    }),
);

console.log('PDF_HEADER_POLICY_VERIFIED=true');

assert.equal(
    normalizeDocumentRowVersion('9007199254740993'),
    '9007199254740993',
);

assert.throws(
    () => normalizeDocumentRowVersion(
        '18446744073709551616',
    ),
);

const document = {
    rowVersion: '9007199254740993',
    versionNumber: 1,
    status: 'active',
    archivedAt: null,
};

assert.doesNotThrow(
    () => assertCurrentDocumentVersion(
        document,
        document.rowVersion,
    ),
);

assert.throws(
    () => assertCurrentDocumentVersion(
        document,
        '9007199254740992',
    ),
);

console.log('STALE_DOCUMENT_MUTATION_REJECTED=true');

for (const operation of [
    'metadata',
    'replace',
    'archive',
]) {
    assert.doesNotThrow(
        () => assertDocumentMutationAllowed({
            document,
            evidenceProtected: false,
            operation,
        }),
    );

    assert.throws(
        () => assertDocumentMutationAllowed({
            document,
            evidenceProtected: true,
            operation,
        }),
    );

    assert.throws(
        () => assertDocumentMutationAllowed({
            document,
            evidenceProtected: undefined,
            operation,
        }),
    );

    assert.throws(
        () => assertDocumentMutationAllowed({
            document: {
                ...document,
                archivedAt:
                    '2026-01-01 00:00:00',
            },
            evidenceProtected: false,
            operation,
        }),
    );
}

console.log('COMMERCIAL_EVIDENCE_PROTECTION_VERIFIED=true');
console.log('ARCHIVED_DOCUMENT_MUTATION_BLOCKED=true');

assert.equal(nextDocumentVersion(1), 2);

assert.throws(
    () => nextDocumentVersion(4294967295),
);

console.log('DOCUMENT_VERSION_SEQUENCE_VERIFIED=true');

assert.throws(
    () => createPrivateDocumentStorage({
        privateRoot: 'relative-directory',
    }),
);

assert.throws(
    () => createPrivateDocumentStorage({
        privateRoot: tmpdir(),
        provider: 'unsupported',
    }),
);

const isolatedRoot = await mkdtemp(
    path.join(
        tmpdir(),
        'eccomiimos-document-contract-',
    ),
);

try {
    const storage = createPrivateDocumentStorage({
        privateRoot: isolatedRoot,
        maximumBytes: 1024,
    });

    await storage.write(key, buffer);

    assert.deepEqual(
        await storage.read(
            key,
            buffer.length,
        ),
        buffer,
    );

    console.log('ISOLATED_PRIVATE_STORAGE_VERIFIED=true');

    await assert.rejects(
        storage.write(
            key,
            Buffer.from('replacement'),
        ),
    );

    assert.deepEqual(
        await storage.read(
            key,
            buffer.length,
        ),
        buffer,
    );

    console.log('EXISTING_DOCUMENT_OVERWRITE_BLOCKED=true');

    await assert.rejects(
        storage.read(
            key,
            buffer.length + 1,
        ),
    );

    await assert.rejects(
        storage.read(
            '../unsafe.pdf',
            buffer.length,
        ),
    );

    await assert.rejects(
        storage.write(
            `${randomUUID()}.pdf`,
            Buffer.alloc(1025),
        ),
    );

    await writeFile(
        path.join(
            isolatedRoot,
            'documents',
            key,
        ),
        Buffer.from('tampered-size'),
    );

    await assert.rejects(
        storage.read(
            key,
            buffer.length,
        ),
    );

    console.log('STORAGE_SIZE_MISMATCH_REJECTED=true');
} finally {
    await rm(isolatedRoot, {
        recursive: true,
        force: true,
    });
}

console.log('ISOLATED_DOCUMENT_FIXTURES_REMOVED=true');
console.log('OFFLINE_DOCUMENT_LIFECYCLE_CONTRACTS_VERIFIED=true');
