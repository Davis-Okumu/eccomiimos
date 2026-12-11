import {
    randomUUID,
    createHash,
} from 'node:crypto';

import {
    withTransaction,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertAdmin,
    invalid,
    auditFinance,
} from '../invoices/finance.shared.js';

import {
    detectFileType,
} from '../../utils/file.utils.js';

import {
    config,
} from '../../config/env.js';

import {
    writeDocumentFile,
} from './document.storage.js';

import {
    findDocument,
} from './document.repository.js';

import {
    DOCUMENT_MAX_BYTES,
    assertDocumentPdf,
    assertCurrentDocumentVersion,
    assertDocumentMutationAllowed,
    nextDocumentVersion,
} from './document-lifecycle.policy.js';

import {
    lockLifecycleDocument,
    hasCommercialEvidence,
    updateDocumentMetadata,
    appendDocumentVersion,
    revokeAllDocumentAccess,
    archiveDocumentRecord,
    listDocumentVersions,
    listArchivedDocumentRecords,
} from './document-lifecycle.repository.js';

async function requireMutableDocument({
    publicId,
    expectedRowVersion,
    operation,
    executor,
}) {
    const document = await lockLifecycleDocument(
        publicId,
        executor,
    );

    if (!document) {
        throw new NotFoundError(
            'Document not found.',
        );
    }

    const evidenceProtected =
        await hasCommercialEvidence(
            document.id,
            executor,
        );

    try {
        assertCurrentDocumentVersion(
            document,
            expectedRowVersion,
        );

        assertDocumentMutationAllowed({
            document,
            evidenceProtected,
            operation,
        });
    } catch {
        invalid('documentState');
    }

    return document;
}

async function validateReplacement(file) {
    try {
        assertDocumentPdf(
            file,
            Math.min(
                config.storage.maxFileSizeBytes,
                DOCUMENT_MAX_BYTES,
            ),
        );

        const detected = await detectFileType(
            file.buffer,
        );

        if (
            !detected ||
            detected.mime !== 'application/pdf'
        ) {
            invalid('file');
        }
    } catch {
        invalid('file');
    }
}

export async function editDocumentMetadata(
    publicId,
    input,
    auth,
) {
    assertAdmin(auth, 'documents', 'update');

    return withTransaction(async (connection) => {
        const document = await requireMutableDocument({
            publicId,
            expectedRowVersion: input.expectedRowVersion,
            operation: 'metadata',
            executor: connection,
        });

        const updated = await updateDocumentMetadata({
            documentId: document.id,
            expectedRowVersion: input.expectedRowVersion,
            title: input.title,
            description: input.description ?? null,
        }, connection);

        if (updated.affectedRows !== 1) {
            invalid('expectedRowVersion');
        }

        await auditFinance({
            auth,
            resource: 'documents',
            publicId,
            action: 'update',
            executor: connection,
        });

        return findDocument(
            publicId,
            null,
            connection,
        );
    });
}

export async function replaceDocumentVersion(
    publicId,
    input,
    file,
    auth,
) {
    assertAdmin(auth, 'documents', 'update');

    await validateReplacement(file);

    const storageKey = `${randomUUID()}.pdf`;

    const checksum = createHash('sha256')
        .update(file.buffer)
        .digest('hex');

    return withTransaction(async (connection) => {
        const document = await requireMutableDocument({
            publicId,
            expectedRowVersion: input.expectedRowVersion,
            operation: 'replace',
            executor: connection,
        });

        const nextVersion = nextDocumentVersion(
            document.versionNumber,
        );

        await writeDocumentFile(
            storageKey,
            file.buffer,
        );

        const versionPublicId =
            await appendDocumentVersion({
                documentId: document.id,
                expectedRowVersion:
                    input.expectedRowVersion,
                nextVersion,
                administratorId: auth.actorId,
                file,
                changeNotes: input.changeNotes ?? null,
                storageKey,
                checksum,
            }, connection);

        // Do not automatically share the replacement
        // with customers who could access an older file.
        await revokeAllDocumentAccess(
            document.id,
            connection,
        );

        await auditFinance({
            auth,
            resource: 'documents',
            publicId,
            action: 'update',
            executor: connection,
        });

        // On transaction failure or uncertain commit,
        // retain the newly written private file.
        // Never delete a potentially committed object.
        // Unreferenced objects require controlled review.

        return {
            document: await findDocument(
                publicId,
                null,
                connection,
            ),
            versionPublicId,
            versionNumber: nextVersion,
            accessReviewRequired: true,
        };
    });
}

export async function archiveDocument(
    publicId,
    input,
    auth,
) {
    assertAdmin(auth, 'documents', 'archive');

    return withTransaction(async (connection) => {
        const document = await requireMutableDocument({
            publicId,
            expectedRowVersion: input.expectedRowVersion,
            operation: 'archive',
            executor: connection,
        });

        const result = await archiveDocumentRecord({
            documentId: document.id,
            expectedRowVersion: input.expectedRowVersion,
        }, connection);

        if (result.affectedRows !== 1) {
            invalid('expectedRowVersion');
        }

        await revokeAllDocumentAccess(
            document.id,
            connection,
        );

        await auditFinance({
            auth,
            resource: 'documents',
            publicId,
            action: 'archive',
            executor: connection,
        });

        return {
            publicId,
            status: 'archived',
            archived: true,
        };
    });
}

export async function getDocumentVersionHistory(
    publicId,
    auth,
) {
    assertAdmin(auth, 'documents', 'read');

    return withTransaction(async (connection) => {
        const document = await lockLifecycleDocument(
            publicId,
            connection,
        );

        if (!document) {
            throw new NotFoundError(
                'Document not found.',
            );
        }

        const versions = await listDocumentVersions(
            document.id,
            connection,
        );

        return {
            documentPublicId: publicId,
            currentVersionNumber:
                document.versionNumber,
            versions,
            historyLimit: 100,
        };
    });
}

export async function getArchivedDocuments(
    input,
    auth,
) {
    assertAdmin(auth, 'documents', 'read');

    return listArchivedDocumentRecords(input);
}
