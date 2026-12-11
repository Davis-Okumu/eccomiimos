export const DOCUMENT_MAX_BYTES =
    10 * 1024 * 1024;

const storageKeyPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.pdf$/i;

export function assertDocumentStorageKey(value) {
    if (
        typeof value !== 'string' ||
        !storageKeyPattern.test(value)
    ) {
        throw new TypeError(
            'Invalid document storage key.',
        );
    }

    return value;
}

export function normalizeDocumentSize(
    value,
    maximum = DOCUMENT_MAX_BYTES,
) {
    if (
        !Number.isSafeInteger(maximum) ||
        maximum < 1 ||
        maximum > DOCUMENT_MAX_BYTES
    ) {
        throw new RangeError(
            'Invalid document size limit.',
        );
    }

    if (
        !['number', 'string'].includes(typeof value) ||
        !/^[1-9][0-9]{0,19}$/.test(String(value))
    ) {
        throw new RangeError(
            'Invalid document size.',
        );
    }

    const size = Number(value);

    if (
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > maximum
    ) {
        throw new RangeError(
            'Document size exceeds configured limit.',
        );
    }

    return size;
}

export function assertDocumentPdf(
    file,
    maximum = DOCUMENT_MAX_BYTES,
) {
    if (
        !file ||
        !Buffer.isBuffer(file.buffer) ||
        file.mimeType !== 'application/pdf'
    ) {
        throw new TypeError(
            'A PDF document is required.',
        );
    }

    normalizeDocumentSize(
        file.buffer.length,
        maximum,
    );

    if (
        file.buffer.length < 6 ||
        file.buffer.subarray(0, 5)
            .toString('ascii') !== '%PDF-'
    ) {
        throw new TypeError(
            'Invalid PDF signature.',
        );
    }

    if (
        typeof file.originalName !== 'string' ||
        !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,179}$/
            .test(file.originalName) ||
        file.originalName.endsWith('.') ||
        /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i
            .test(file.originalName)
    ) {
        throw new TypeError(
            'Invalid document filename.',
        );
    }

    return file;
}

export function normalizeDocumentRowVersion(value) {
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

export function assertCurrentDocumentVersion(
    document,
    expectedRowVersion,
) {
    const expected = normalizeDocumentRowVersion(
        expectedRowVersion,
    );

    if (
        !document ||
        String(document.rowVersion) !== expected
    ) {
        throw new Error(
            'Document changed. Reload before continuing.',
        );
    }

    if (
        BigInt(expected) === 18446744073709551615n
    ) {
        throw new RangeError(
            'Document row version exhausted.',
        );
    }
}

export function assertDocumentMutationAllowed({
    document,
    evidenceProtected,
    operation,
}) {
    if (
        !document ||
        document.archivedAt !== null ||
        evidenceProtected !== false
    ) {
        throw new Error(
            'Document mutation is not permitted.',
        );
    }

    if (operation === 'archive') {
        const allowedStatuses = new Set([
            'draft',
            'active',
            'under_review',
            'approved',
            'rejected',
            'superseded',
        ]);

        if (!allowedStatuses.has(document.status)) {
            throw new Error(
                'Document cannot be archived.',
            );
        }

        return;
    }

    if (
        !['metadata', 'replace'].includes(operation) ||
        document.status !== 'active'
    ) {
        throw new Error(
            'Only active documents can be modified.',
        );
    }
}

export function nextDocumentVersion(value) {
    const current = Number(value);

    if (
        !Number.isSafeInteger(current) ||
        current < 1 ||
        current >= 4294967295
    ) {
        throw new RangeError(
            'Invalid document version sequence.',
        );
    }

    return current + 1;
}
