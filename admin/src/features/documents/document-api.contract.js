export const DOCUMENT_TYPES = Object.freeze({
    agreement: 'Agreement',
    invoice: 'Invoice',
    receipt: 'Receipt',
    property_document: 'Property document',
    project_document: 'Project document',
    quotation: 'Quotation',
    other: 'Other document',
});

export const DOCUMENT_MAX_BYTES =
    10 * 1024 * 1024;

const uuidPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function documentId(value) {
    if (
        typeof value !== 'string' ||
        !uuidPattern.test(value)
    ) {
        throw new TypeError(
            'Invalid document identifier.',
        );
    }

    return value;
}

export function documentRowVersion(value) {
    if (
        typeof value !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(value) ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid document row version.',
        );
    }

    return value;
}

function text(value, maximum, required = false) {
    if (typeof value !== 'string') {
        throw new TypeError('Invalid document text.');
    }

    const result = value.trim();

    if (
        result.length > maximum ||
        (required && !result.length)
    ) {
        throw new RangeError(
            'Invalid document text length.',
        );
    }

    return result;
}

function documentType(value) {
    if (
        !Object.prototype.hasOwnProperty.call(
            DOCUMENT_TYPES,
            value,
        )
    ) {
        throw new TypeError(
            'Invalid document type.',
        );
    }

    return value;
}

function validatePagination({ page = 1, limit = 20 } = {}) {
    if (
        !Number.isInteger(page) ||
        page < 1 ||
        page > 100000 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new RangeError(
            'Invalid document pagination.',
        );
    }

    return { page, limit };
}

export function normalizeDocument(value) {
    if (!value || typeof value !== 'object') {
        throw new TypeError(
            'Invalid document response.',
        );
    }

    return {
        publicId: documentId(value.publicId),
        title: text(value.title, 255, true),
        description: value.description == null
            ? ''
            : text(value.description, 5000),

        documentType: text(
            value.documentType,
            100,
            true,
        ),

        status: text(value.status, 50, true),

        versionNumber: Number.isSafeInteger(
            value.versionNumber,
        ) && value.versionNumber > 0
            ? value.versionNumber
            : (() => {
                throw new TypeError(
                    'Invalid document version.',
                );
            })(),

        rowVersion: documentRowVersion(
            value.rowVersion,
        ),

        clientPublicId: value.clientPublicId == null
            ? null
            : documentId(value.clientPublicId),

        expiryDate: value.expiryDate ?? null,
        createdAt: value.createdAt ?? null,
        updatedAt: value.updatedAt ?? null,
        archivedAt: value.archivedAt ?? null,
    };
}

function unwrap(payload) {
    if (
        payload?.success !== true ||
        !Object.prototype.hasOwnProperty.call(
            payload,
            'data',
        )
    ) {
        throw new TypeError(
            'Unexpected document API response.',
        );
    }

    return payload.data;
}

function normalizeList(payload) {
    const data = unwrap(payload);
    const pagination = payload?.metadata?.pagination;

    if (
        !Array.isArray(data) ||
        !pagination ||
        !Number.isSafeInteger(pagination.page) ||
        pagination.page < 1 ||
        !Number.isSafeInteger(pagination.limit) ||
        pagination.limit < 1 ||
        pagination.limit > 100 ||
        !Number.isSafeInteger(pagination.total) ||
        pagination.total < 0 ||
        data.length > pagination.limit ||
        data.length > pagination.total
    ) {
        throw new TypeError(
            'Invalid document collection response.',
        );
    }

    return {
        items: data.map(normalizeDocument),
        pagination: {
            page: pagination.page,
            limit: pagination.limit,
            total: pagination.total,
            totalPages: Math.ceil(
                pagination.total /
                pagination.limit,
            ),
        },
    };
}

function assertPdf(file) {
    if (
        typeof File === 'undefined' ||
        !(file instanceof File) ||
        file.type !== 'application/pdf' ||
        !file.name.toLowerCase().endsWith('.pdf') ||
        file.size < 1 ||
        file.size > DOCUMENT_MAX_BYTES
    ) {
        throw new TypeError(
            'Select a PDF document up to 10 MB.',
        );
    }
}

function appendPdf(form, file) {
    assertPdf(file);

    form.append('file', file);

    return form;
}

export function createDocumentApi({
    role,
    request,
    isAuthorized,
}) {
    if (
        !['client', 'admin'].includes(role) ||
        typeof request !== 'function' ||
        typeof isAuthorized !== 'function'
    ) {
        throw new TypeError(
            'Document transport configuration required.',
        );
    }

    const base = `/${role}/documents`;

    async function call(options, administrator = false) {
        if (
            (administrator && role !== 'admin') ||
            isAuthorized() !== true
        ) {
            throw new Error(
                'Document access is unavailable.',
            );
        }

        return request({
            ...options,
            path: `${base}${options.path}`,
        });
    }

    function relationshipType(value) {
        if (
            ![
                'property',
                'project',
                'contract',
                'invoice',
            ].includes(value)
        ) {
            throw new TypeError(
                'Invalid document relationship type.',
            );
        }

        return value;
    }

    return Object.freeze({
        async relationships(id, input, signal) {
            const payload = await call({
                method: 'GET',
                path: `/${documentId(id)}/relationships`,
                params: {
                    ...validatePagination(input),
                    type: relationshipType(input.type),
                },
                signal,
            }, true);

            const data = unwrap(payload);
            const pagination =
                payload?.metadata?.pagination;

            if (
                !Array.isArray(data) ||
                !pagination ||
                !Number.isSafeInteger(pagination.total) ||
                pagination.total < 0 ||
                !Number.isSafeInteger(pagination.page) ||
                pagination.page < 1 ||
                !Number.isSafeInteger(pagination.limit) ||
                pagination.limit < 1 ||
                pagination.limit > 100 ||
                data.length > pagination.limit ||
                data.length > pagination.total
            ) {
                throw new TypeError(
                    'Invalid relationship collection.',
                );
            }

            return {
                items: data.map(item => ({
                    type: relationshipType(item.type),
                    targetPublicId:
                        documentId(item.targetPublicId),
                    documentRole:
                        item.documentRole ?? null,
                    createdAt:
                        item.createdAt ?? null,
                })),
                pagination,
            };
        },

        async modifyRelationship(id, input, signal) {
            if (
                !['link', 'unlink'].includes(
                    input.operation,
                )
            ) {
                throw new TypeError(
                    'Invalid relationship operation.',
                );
            }

            const type = relationshipType(input.type);

            const targetPublicId =
                documentId(input.targetPublicId);

            const result = unwrap(await call({
                method: 'POST',
                path: `/${documentId(id)}/relationships`,
                data: {
                    type,
                    targetPublicId,
                    operation: input.operation,
                    expectedRowVersion:
                        documentRowVersion(
                            input.expectedRowVersion,
                        ),
                },
                signal,
            }, true));

            if (
                !result ||
                result.documentPublicId !== id ||
                result.targetPublicId !== targetPublicId ||
                result.type !== type ||
                result.accessGranted !== false ||
                result.linked !==
                    (input.operation === 'link') ||
                typeof result.changed !== 'boolean'
            ) {
                throw new TypeError(
                    'Unexpected relationship result.',
                );
            }

            return {
                ...result,
                rowVersion: documentRowVersion(
                    result.rowVersion,
                ),
            };
        },

        async list(input = {}, signal) {
            const payload = await call({
                method: 'GET',
                path: '',
                params: validatePagination(input),
                signal,
            });

            return normalizeList(payload);
        },

        async detail(id, signal) {
            const payload = await call({
                method: 'GET',
                path: `/${documentId(id)}`,
                signal,
            });

            return normalizeDocument(
                unwrap(payload),
            );
        },

        async download(id, signal) {
            const blob = await call({
                method: 'GET',
                path: `/${documentId(id)}/download`,
                responseType: 'blob',
                signal,
            });

            if (
                !(blob instanceof Blob) ||
                blob.type !== 'application/pdf' ||
                blob.size < 1 ||
                blob.size > DOCUMENT_MAX_BYTES
            ) {
                throw new TypeError(
                    'Unexpected document download.',
                );
            }

            if (
                await blob.slice(0, 5).text() !== '%PDF-'
            ) {
                throw new TypeError(
                    'Invalid PDF download.',
                );
            }

            return blob;
        },

        async archived(input = {}, signal) {
            const payload = await call({
                method: 'GET',
                path: '/archived',
                params: validatePagination(input),
                signal,
            }, true);

            return normalizeList(payload);
        },

        async upload(input, file, signal) {
            const form = new FormData();

            form.append(
                'title',
                text(input.title, 255, true),
            );

            form.append(
                'documentType',
                documentType(input.documentType),
            );

            if (input.description) {
                form.append(
                    'description',
                    text(input.description, 5000),
                );
            }

            if (input.clientPublicId) {
                form.append(
                    'clientPublicId',
                    documentId(input.clientPublicId),
                );
            }

            appendPdf(form, file);

            return normalizeDocument(
                unwrap(await call({
                    method: 'POST',
                    path: '',
                    data: form,
                    signal,
                }, true)),
            );
        },

        async edit(id, input, signal) {
            return normalizeDocument(
                unwrap(await call({
                    method: 'PATCH',
                    path: `/${documentId(id)}`,
                    data: {
                        expectedRowVersion:
                            documentRowVersion(
                                input.expectedRowVersion,
                            ),

                        title: text(
                            input.title,
                            255,
                            true,
                        ),

                        description: input.description == null
                            ? null
                            : text(input.description, 5000),
                    },
                    signal,
                }, true)),
            );
        },

        async versions(id, signal) {
            const result = unwrap(await call({
                method: 'GET',
                path: `/${documentId(id)}/versions`,
                signal,
            }, true));

            if (
                !result ||
                !Array.isArray(result.versions) ||
                result.versions.length > 100
            ) {
                throw new TypeError(
                    'Invalid version history response.',
                );
            }

            return result;
        },

        async replace(id, input, file, signal) {
            const form = new FormData();

            form.append(
                'expectedRowVersion',
                documentRowVersion(
                    input.expectedRowVersion,
                ),
            );

            if (input.changeNotes) {
                form.append(
                    'changeNotes',
                    text(input.changeNotes, 5000),
                );
            }

            appendPdf(form, file);

            const result = unwrap(await call({
                method: 'POST',
                path: `/${documentId(id)}/versions`,
                data: form,
                signal,
            }, true));

            if (
                !result ||
                result.accessReviewRequired !== true
            ) {
                throw new TypeError(
                    'Unexpected replacement response.',
                );
            }

            return {
                document: normalizeDocument(
                    result.document,
                ),
                versionPublicId: documentId(
                    result.versionPublicId,
                ),
                accessReviewRequired: true,
            };
        },

        async grants(id, signal) {
            const result = unwrap(await call({
                method: 'GET',
                path: `/${documentId(id)}/access`,
                signal,
            }, true));

            if (!Array.isArray(result)) {
                throw new TypeError(
                    'Invalid document grants.',
                );
            }

            return result;
        },

        async grant(id, input, signal) {
            if (typeof input.canDownload !== 'boolean') {
                throw new TypeError(
                    'Explicit download permission required.',
                );
            }

            let expiresAt = null;

            if (input.expiresAt) {
                const date = new Date(input.expiresAt);

                if (
                    !Number.isFinite(date.getTime()) ||
                    date.getTime() <= Date.now()
                ) {
                    throw new RangeError(
                        'Invalid grant expiry.',
                    );
                }

                expiresAt = date.toISOString();
            }

            return unwrap(await call({
                method: 'POST',
                path: `/${documentId(id)}/access`,
                data: {
                    clientPublicId: documentId(
                        input.clientPublicId,
                    ),
                    canDownload: input.canDownload,
                    expiresAt,
                },
                signal,
            }, true));
        },

        async revoke(id, clientPublicId, signal) {
            return unwrap(await call({
                method: 'POST',
                path: `/${documentId(id)}/access/revoke`,
                data: {
                    clientPublicId:
                        documentId(clientPublicId),
                },
                signal,
            }, true));
        },

        async archive(id, expectedRowVersion, signal) {
            return unwrap(await call({
                method: 'POST',
                path: `/${documentId(id)}/archive`,
                data: {
                    expectedRowVersion:
                        documentRowVersion(
                            expectedRowVersion,
                        ),
                },
                signal,
            }, true));
        },
    });
}
