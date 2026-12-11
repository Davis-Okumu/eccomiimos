import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    paginate,
} from '../invoices/finance.shared.js';

export async function lockLifecycleDocument(
    publicId,
    executor,
) {
    if (!executor) {
        throw new TypeError(
            'Document transaction required.',
        );
    }

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id AS publicId,
            status,
            current_version_number AS versionNumber,
            CAST(row_version AS CHAR) AS rowVersion,
            archived_at AS archivedAt
         FROM documents
         WHERE public_id = ?
           AND visibility = 'private'
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function hasCommercialEvidence(
    documentId,
    executor,
) {
    if (!executor) {
        throw new TypeError(
            'Document transaction required.',
        );
    }

    const evidence = await queryOne(
        `SELECT CAST(s.id AS CHAR) AS id
         FROM commercial_evidence_sources s
         JOIN document_versions v
           ON v.id = s.document_version_id
         WHERE v.document_id = ?
         LIMIT 1
         FOR UPDATE`,
        [documentId],
        executor,
    );

    return Boolean(evidence);
}

export async function updateDocumentMetadata({
    documentId,
    expectedRowVersion,
    title,
    description,
}, executor) {
    return executeMutation(
        `UPDATE documents
         SET title = ?,
             description = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND visibility = 'private'
           AND status = 'active'
           AND archived_at IS NULL`,
        [
            title,
            description,
            documentId,
            expectedRowVersion,
        ],
        executor,
    );
}

export async function appendDocumentVersion({
    documentId,
    expectedRowVersion,
    nextVersion,
    administratorId,
    file,
    changeNotes,
    storageKey,
    checksum,
}, executor) {
    if (!executor) {
        throw new TypeError(
            'Document transaction required.',
        );
    }

    const media = await executeMutation(
        `INSERT INTO media (
            public_id,
            uploaded_by_admin_id,
            storage_provider,
            storage_key,
            original_filename,
            mime_type,
            size_bytes,
            checksum,
            visibility,
            status
         ) VALUES (
            ?, ?, 'local', ?, ?,
            'application/pdf', ?, ?,
            'private', 'active'
         )`,
        [
            randomUUID(),
            administratorId,
            storageKey,
            file.originalName,
            file.buffer.length,
            checksum,
        ],
        executor,
    );

    if (
        media.affectedRows !== 1 ||
        !media.insertId
    ) {
        throw new Error(
            'Document media insertion failed.',
        );
    }

    const versionPublicId = randomUUID();

    const version = await executeMutation(
        `INSERT INTO document_versions (
            public_id,
            document_id,
            media_id,
            version_number,
            uploaded_by_admin_id,
            change_notes
         ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
            versionPublicId,
            documentId,
            media.insertId,
            nextVersion,
            administratorId,
            changeNotes,
        ],
        executor,
    );

    if (version.affectedRows !== 1) {
        throw new Error(
            'Document version insertion failed.',
        );
    }

    const updated = await executeMutation(
        `UPDATE documents
         SET current_version_number = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND archived_at IS NULL
           AND status = 'active'`,
        [
            nextVersion,
            documentId,
            expectedRowVersion,
        ],
        executor,
    );

    if (updated.affectedRows !== 1) {
        throw new Error(
            'Document version transition failed.',
        );
    }

    return versionPublicId;
}

export async function revokeAllDocumentAccess(
    documentId,
    executor,
) {
    if (!executor) {
        throw new TypeError(
            'Document transaction required.',
        );
    }

    await executeMutation(
        `UPDATE document_access_grants
         SET revoked_at = UTC_TIMESTAMP(6)
         WHERE document_id = ?
           AND revoked_at IS NULL`,
        [documentId],
        executor,
    );

    await executeMutation(
        `UPDATE document_share_links
         SET revoked_at = UTC_TIMESTAMP(6)
         WHERE document_id = ?
           AND revoked_at IS NULL`,
        [documentId],
        executor,
    );
}

export async function archiveDocumentRecord({
    documentId,
    expectedRowVersion,
}, executor) {
    return executeMutation(
        `UPDATE documents
         SET status = 'archived',
             archived_at = UTC_TIMESTAMP(6),
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND archived_at IS NULL
           AND visibility = 'private'`,
        [
            documentId,
            expectedRowVersion,
        ],
        executor,
    );
}

export async function listDocumentVersions(
    documentId,
    executor,
) {
    return queryRows(
        `SELECT
            v.public_id AS publicId,
            v.version_number AS versionNumber,
            v.change_notes AS changeNotes,
            v.created_at AS createdAt,
            m.original_filename AS originalName,
            m.mime_type AS mimeType,
            CAST(m.size_bytes AS CHAR) AS sizeBytes
         FROM document_versions v
         JOIN media m ON m.id = v.media_id
         WHERE v.document_id = ?
         ORDER BY v.version_number DESC
         LIMIT 100`,
        [documentId],
        executor,
    );
}

export async function listArchivedDocumentRecords({
    page,
    limit,
}) {
    const where = `
        WHERE d.visibility = 'private'
          AND d.archived_at IS NOT NULL
          AND d.status = 'archived'
    `;

    return paginate({
        select: `
            SELECT
                d.public_id AS publicId,
                d.title,
                d.description,
                d.document_type AS documentType,
                d.status,
                d.current_version_number AS versionNumber,
                CAST(d.row_version AS CHAR) AS rowVersion,
                d.archived_at AS archivedAt,
                d.created_at AS createdAt
            FROM documents d
            ${where}
            ORDER BY d.archived_at DESC, d.id DESC
        `,
        count: `
            SELECT COUNT(*) AS total
            FROM documents d
            ${where}
        `,
        page,
        limit,
    });
}
