import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    paginate,
} from '../invoices/finance.shared.js';

const projection = `
    d.public_id AS publicId,
    d.title,
    d.description,
    d.document_type AS documentType,
    d.status,
    d.current_version_number AS versionNumber,
    CAST(d.row_version AS CHAR) AS rowVersion,
    d.expiry_date AS expiryDate,
    d.created_at AS createdAt,
    d.updated_at AS updatedAt,
    c.public_id AS clientPublicId
`;

function accessCondition(clientId, download = false) {
    if (clientId === null) {
        return {
            sql: '',
            parameters: [],
        };
    }

    return {
        sql: `
            AND d.status = 'active'
            AND (
                d.client_id IS NULL
                OR d.client_id = ?
            )
            AND (
                d.expiry_date IS NULL
                OR d.expiry_date >= UTC_DATE()
            )
            AND EXISTS (
                SELECT 1
                FROM document_access_grants g
                WHERE g.document_id = d.id
                  AND g.client_id = ?
                  AND g.revoked_at IS NULL
                  AND (
                      g.expires_at IS NULL
                      OR g.expires_at > UTC_TIMESTAMP(6)
                  )
                  ${download ? 'AND g.can_download = 1' : ''}
            )
        `,
        parameters: [clientId, clientId],
    };
}

export async function listDocuments({
    page,
    limit,
    clientId = null,
}) {
    const access = accessCondition(clientId);

    const where = `
        WHERE d.archived_at IS NULL
          AND d.visibility = 'private'
          ${access.sql}
    `;

    return paginate({
        select: `
            SELECT ${projection}
            FROM documents d
            LEFT JOIN clients c ON c.id = d.client_id
            ${where}
            ORDER BY d.created_at DESC, d.id DESC
        `,
        count: `
            SELECT COUNT(*) AS total
            FROM documents d
            ${where}
        `,
        parameters: access.parameters,
        page,
        limit,
    });
}

export async function findDocument(
    publicId,
    clientId = null,
    executor,
) {
    const access = accessCondition(clientId);

    return queryOne(
        `SELECT ${projection}
         FROM documents d
         LEFT JOIN clients c ON c.id = d.client_id
         WHERE d.public_id = ?
           AND d.archived_at IS NULL
           AND d.visibility = 'private'
           ${access.sql}`,
        [
            publicId,
            ...access.parameters,
        ],
        executor,
    );
}

export async function lockDocument(publicId, executor) {
    return queryOne(
        `SELECT
            id,
            public_id AS publicId,
            client_id AS clientId,
            status
         FROM documents
         WHERE public_id = ?
           AND archived_at IS NULL
           AND visibility = 'private'
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function insertDocument({
    input,
    file,
    clientId,
    administratorId,
    storageKey,
    checksum,
}, executor) {
    const publicId = randomUUID();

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

    const document = await executeMutation(
        `INSERT INTO documents (
            public_id,
            client_id,
            uploaded_by_admin_id,
            title,
            description,
            document_type,
            visibility,
            status,
            current_version_number
        ) VALUES (
            ?, ?, ?, ?, ?, ?,
            'private', 'active', 1
        )`,
        [
            publicId,
            clientId,
            administratorId,
            input.title,
            input.description ?? null,
            input.documentType,
        ],
        executor,
    );

    await executeMutation(
        `INSERT INTO document_versions (
            public_id,
            document_id,
            media_id,
            version_number,
            uploaded_by_admin_id
        ) VALUES (?, ?, ?, 1, ?)`,
        [
            randomUUID(),
            document.insertId,
            media.insertId,
            administratorId,
        ],
        executor,
    );

    return publicId;
}

export async function grantDocumentAccess({
    documentId,
    clientId,
    administratorId,
    canDownload,
    expiresAt,
}, executor) {
    await executeMutation(
        `INSERT INTO document_access_grants (
            public_id,
            document_id,
            client_id,
            granted_by_admin_id,
            can_download,
            expires_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            granted_by_admin_id = ?,
            can_download = ?,
            expires_at = ?,
            revoked_at = NULL`,
        [
            randomUUID(),
            documentId,
            clientId,
            administratorId,
            canDownload ? 1 : 0,
            expiresAt,
            administratorId,
            canDownload ? 1 : 0,
            expiresAt,
        ],
        executor,
    );
}

export async function revokeDocumentAccess({
    documentId,
    clientId,
}, executor) {
    return executeMutation(
        `UPDATE document_access_grants
         SET revoked_at = UTC_TIMESTAMP(6)
         WHERE document_id = ?
           AND client_id = ?
           AND revoked_at IS NULL`,
        [
            documentId,
            clientId,
        ],
        executor,
    );
}

export async function listDocumentGrants(documentId) {
    return queryRows(
        `SELECT
            g.public_id AS publicId,
            c.public_id AS clientPublicId,
            g.can_download AS canDownload,
            g.expires_at AS expiresAt,
            g.revoked_at AS revokedAt
         FROM document_access_grants g
         JOIN clients c ON c.id = g.client_id
         WHERE g.document_id = ?
         ORDER BY g.created_at DESC`,
        [documentId],
    );
}

export async function findDocumentFile(
    publicId,
    clientId,
    executor,
) {
    const access = accessCondition(clientId, true);

    return queryOne(
        `SELECT
            d.id AS documentId,
            dv.id AS versionId,
            m.storage_key AS storageKey,
            m.original_filename AS originalName,
            m.checksum,
            m.size_bytes AS sizeBytes
         FROM documents d
         JOIN document_versions dv
           ON dv.document_id = d.id
           AND dv.version_number = d.current_version_number
         JOIN media m ON m.id = dv.media_id
         WHERE d.public_id = ?
           AND d.archived_at IS NULL
           AND d.visibility = 'private'
           AND d.status = 'active'
           AND m.archived_at IS NULL
           AND m.visibility = 'private'
           AND m.status = 'active'
           AND m.storage_provider = 'local'
           AND m.mime_type = 'application/pdf'
           AND m.uploaded_by_client_id IS NULL
           ${access.sql}
         FOR UPDATE`,
        [
            publicId,
            ...access.parameters,
        ],
        executor,
    );
}

export async function recordDocumentDownload({
    documentId,
    versionId,
    auth,
}, executor) {
    await executeMutation(
        `INSERT INTO document_access_logs (
            public_id,
            document_id,
            document_version_id,
            client_id,
            administrator_id,
            access_type
        ) VALUES (?, ?, ?, ?, ?, 'download')`,
        [
            randomUUID(),
            documentId,
            versionId,
            auth.actorType === 'client'
                ? auth.actorId
                : null,
            auth.actorType === 'admin'
                ? auth.actorId
                : null,
        ],
        executor,
    );
}
