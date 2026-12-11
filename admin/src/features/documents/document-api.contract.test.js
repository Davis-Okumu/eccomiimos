import assert from 'node:assert/strict';

import {
    createDocumentApi,
    documentId,
    documentRowVersion,
} from './document-api.contract.js';

const id =
    '11111111-1111-4111-8111-111111111111';

const record = {
    publicId: id,
    title: 'Offline sample document',
    description: 'Synthetic fixture',
    documentType: 'agreement',
    status: 'active',
    versionNumber: 1,
    rowVersion: '9007199254740993',
};

const calls = [];

let authorized = true;

function request(options) {
    calls.push(options);

    if (options.responseType === 'blob') {
        return Promise.resolve(
            new Blob(
                ['%PDF-1.4\nSynthetic fixture'],
                { type: 'application/pdf' },
            ),
        );
    }

    return Promise.resolve({
        success: true,
        data: [record],
        metadata: {
            pagination: {
                page: 1,
                limit: 20,
                total: 1,
            },
        },
    });
}

const customer = createDocumentApi({
    role: 'client',
    request,
    isAuthorized: () => authorized,
});

const result = await customer.list();

assert.equal(
    calls[0].path,
    '/client/documents',
);

assert.equal(result.items[0].publicId, id);
assert.equal(result.pagination.total, 1);

console.log('CUSTOMER_DOCUMENT_NAMESPACE_VERIFIED=true');

await assert.rejects(
    customer.archived(),
);

await assert.rejects(
    customer.archive(id, '1'),
);

assert.equal(calls.length, 1);

console.log('CUSTOMER_ADMIN_OPERATIONS_BLOCKED=true');

await assert.rejects(
    customer.download('../unsafe.pdf'),
);

await assert.rejects(
    customer.list({ page: 0 }),
);

assert.equal(calls.length, 1);

console.log('INVALID_DOCUMENT_INPUT_REJECTED=true');

const downloaded = await customer.download(id);

assert.equal(downloaded.type, 'application/pdf');

assert.equal(
    calls.at(-1).path,
    `/client/documents/${id}/download`,
);

console.log('PDF_DOWNLOAD_CONTRACT_VERIFIED=true');

authorized = false;

await assert.rejects(customer.list());

assert.equal(calls.length, 2);

console.log('REVOKED_AUTHORIZATION_REJECTED=true');

authorized = true;

const administrator = createDocumentApi({
    role: 'admin',
    request,
    isAuthorized: () => authorized,
});

await administrator.archived();

assert.equal(
    calls.at(-1).path,
    '/admin/documents/archived',
);

console.log('ADMIN_DOCUMENT_NAMESPACE_VERIFIED=true');

const pdf = new File(
    ['%PDF-1.4\nSynthetic fixture'],
    'fixture.pdf',
    { type: 'application/pdf' },
);

const adminMutations = createDocumentApi({
    role: 'admin',
    isAuthorized: () => true,

    async request(options) {
        calls.push(options);

        if (options.path.endsWith('/versions')) {
            return {
                success: true,
                data: {
                    document: {
                        ...record,
                        versionNumber: 2,
                    },
                    versionPublicId: id,
                    accessReviewRequired: true,
                },
            };
        }

        return {
            success: true,
            data: record,
        };
    },
});

await adminMutations.upload({
    title: record.title,
    documentType: 'agreement',
}, pdf);

assert.equal(
    calls.at(-1).path,
    '/admin/documents',
);

assert.equal(
    calls.at(-1).data.get('title'),
    record.title,
);

assert.ok(
    calls.at(-1).data.get('file') instanceof File,
);

console.log('MULTIPART_UPLOAD_CONTRACT_VERIFIED=true');

await adminMutations.replace(
    id,
    {
        expectedRowVersion: record.rowVersion,
        changeNotes: 'Sample revision',
    },
    pdf,
);

assert.equal(
    calls.at(-1).data.get('expectedRowVersion'),
    record.rowVersion,
);

console.log('REPLACEMENT_VERSION_PRECISION_VERIFIED=true');

await assert.rejects(
    adminMutations.upload({
        title: record.title,
        documentType: 'agreement',
    }, new File(
        ['invalid'],
        'file.exe',
        { type: 'application/octet-stream' },
    )),
);

const badResponse = createDocumentApi({
    role: 'client',
    isAuthorized: () => true,
    request: async () => ({
        success: true,
        data: {
            title: 'Invalid response',
        },
    }),
});

await assert.rejects(badResponse.list());

assert.throws(
    () => documentId('../invalid'),
);

assert.throws(
    () => documentRowVersion(
        '18446744073709551616',
    ),
);

console.log('INVALID_RESPONSE_REJECTED=true');
console.log('OFFLINE_DOCUMENT_API_CONTRACTS_VERIFIED=true');
