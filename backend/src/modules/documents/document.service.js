import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    randomUUID,
    createHash,
} from 'node:crypto';

import {
    queryOne,
    withTransaction,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertAdmin,
    clientScope,
    resolveClient,
    invalid,
    auditFinance,
} from '../invoices/finance.shared.js';

import {
    writeDocumentFile,
    readDocumentFile,
} from './document.storage.js';

import {
    config,
} from '../../config/env.js';

import {
    detectFileType,
} from '../../utils/file.utils.js';

import {
    DOCUMENT_MAX_BYTES,
    assertDocumentPdf,
} from './document-lifecycle.policy.js';

import {
    listDocuments,
    findDocument,
    lockDocument,
    insertDocument,
    grantDocumentAccess,
    revokeDocumentAccess,
    listDocumentGrants,
    findDocumentFile,
    recordDocumentDownload,
} from './document.repository.js';

function readScope(auth) {
    if (auth?.actorType === 'admin') {
        assertAdmin(auth, 'documents', 'read');
        return null;
    }

    return clientScope(auth);
}

export async function getDocuments(input, auth) {
    return listDocuments({
        ...input,
        clientId: readScope(auth),
    });
}

export async function getDocument(publicId, auth) {
    const document = await findDocument(
        publicId,
        readScope(auth),
    );

    if (!document) {
        throw new NotFoundError(
            'Document not found.',
        );
    }

    return document;
}

export async function uploadDocument(input, file, auth) {
    assertAdmin(auth, 'documents', 'create');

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

    const storageKey = `${randomUUID()}.pdf`;

    const checksum = createHash('sha256')
        .update(file.buffer)
        .digest('hex');

    // Validate the client before writing the file.
    if (input.clientPublicId) {
        const client = await queryOne(
            `SELECT id
             FROM clients
             WHERE public_id = ?
               AND archived_at IS NULL
               AND status IN ('active', 'pending')`,
            [input.clientPublicId],
        );

        if (!client) {
            throw new NotFoundError(
                'Client not found.',
            );
        }
    }

    await writeDocumentFile(
        storageKey,
        file.buffer,
    );

    return withTransaction(async (connection) => {
        const client = input.clientPublicId
            ? await resolveClient(
                input.clientPublicId,
                connection,
            )
            : null;

        const publicId = await insertDocument({
            input,
            file,
            clientId: client?.id ?? null,
            administratorId: auth.actorId,
            storageKey,
            checksum,
        }, connection);

        await auditFinance({
            auth,
            resource: 'documents',
            publicId,
            executor: connection,
        });

        // Uploading does not automatically grant access.
        return findDocument(
            publicId,
            null,
            connection,
        );
    });
}

export async function getDocumentGrants(
    publicId,
    auth,
) {
    assertAdmin(auth, 'documents', 'read');

    const document = await queryOne(
        `SELECT id
         FROM documents
         WHERE public_id = ?
           AND archived_at IS NULL
           AND visibility = 'private'`,
        [publicId],
    );

    if (!document) {
        throw new NotFoundError(
            'Document not found.',
        );
    }

    return listDocumentGrants(document.id);
}

export async function grantAccess(
    publicId,
    input,
    auth,
) {
    assertAdmin(auth, 'documents', 'update');

    let expiresAt = null;

    if (input.expiresAt) {
        const date = new Date(input.expiresAt);

        if (
            !Number.isFinite(date.getTime()) ||
            date.getTime() <= Date.now()
        ) {
            invalid('expiresAt');
        }

        expiresAt = date.toISOString()
            .slice(0, 23)
            .replace('T', ' ');
    }

    return withTransaction(async (connection) => {
        const document = await lockDocument(
            publicId,
            connection,
        );

        if (!document || document.status !== 'active') {
            throw new NotFoundError(
                'Document not found.',
            );
        }

        const client = await resolveClient(
            input.clientPublicId,
            connection,
        );

        // Client-specific documents cannot be shared
        // with unrelated clients.
        if (
            document.clientId !== null &&
            String(document.clientId) !== String(client.id)
        ) {
            invalid('clientPublicId');
        }

        // A document notification is generated only when
        // the actual customer gains visible document access.
        // Updating an already-active grant does not notify again.
        const previouslyVisible = await findDocument(
            publicId,
            client.id,
            connection,
        );

        await grantDocumentAccess({
            documentId: document.id,
            clientId: client.id,
            administratorId: auth.actorId,
            canDownload: input.canDownload,
            expiresAt,
        }, connection);

        await auditFinance({
            auth,
            resource: 'documents',
            publicId,
            action: 'update',
            executor: connection,
        });

        const nowVisible = await findDocument(
            publicId,
            client.id,
            connection,
        );

        if (!previouslyVisible && nowVisible) {
            await publishBusinessNotification({
                eventName: BUSINESS_NOTIFICATION_EVENTS.DOCUMENT_SHARED,
                clientId: client.id,
                subjectPublicId: publicId,

                // A genuinely new access transition is a new event.
                // The document row is already locked by this transaction.
                occurrence: randomUUID(),
            }, connection);
        }

        return {
            documentPublicId: publicId,
            clientPublicId: input.clientPublicId,
            canDownload: input.canDownload,
            granted: true,
        };
    });
}

export async function revokeAccess(
    publicId,
    input,
    auth,
) {
    assertAdmin(auth, 'documents', 'update');

    return withTransaction(async (connection) => {
        const document = await lockDocument(
            publicId,
            connection,
        );

        if (!document) {
            throw new NotFoundError(
                'Document not found.',
            );
        }

        // Revocation must also work for inactive clients.
        const client = await queryOne(
            `SELECT id
             FROM clients
             WHERE public_id = ?`,
            [input.clientPublicId],
            connection,
        );

        if (!client) {
            throw new NotFoundError(
                'Client not found.',
            );
        }

        await revokeDocumentAccess({
            documentId: document.id,
            clientId: client.id,
        }, connection);

        await auditFinance({
            auth,
            resource: 'documents',
            publicId,
            action: 'update',
            executor: connection,
        });

        return {
            documentPublicId: publicId,
            clientPublicId: input.clientPublicId,
            revoked: true,
        };
    });
}

export async function downloadDocument(publicId, auth) {
    const clientId = readScope(auth);

    return withTransaction(async (connection) => {
        const file = await findDocumentFile(
            publicId,
            clientId,
            connection,
        );

        if (!file) {
            throw new NotFoundError(
                'Document not found.',
            );
        }

        let buffer;

        try {
            buffer = await readDocumentFile(
                file.storageKey,
                file.sizeBytes,
            );
        } catch (error) {
            if (error.code === 'ENOENT') {
                throw new NotFoundError(
                    'Document file unavailable.',
                );
            }

            throw error;
        }

        const checksum = createHash('sha256')
            .update(buffer)
            .digest('hex');

        if (
            checksum !== file.checksum ||
            buffer.length !== Number(file.sizeBytes)
        ) {
            throw new Error(
                'Document integrity verification failed.',
            );
        }

        await recordDocumentDownload({
            documentId: file.documentId,
            versionId: file.versionId,
            auth,
        }, connection);

        return {
            buffer,
            originalName: file.originalName,
        };
    });
}
