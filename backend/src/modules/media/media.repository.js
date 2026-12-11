import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

const fields = `
    public_id AS publicId,
    original_filename AS originalFilename,
    mime_type AS mimeType,
    CAST(size_bytes AS CHAR) AS sizeBytes,
    width,
    height,
    alt_text AS altText,
    caption,
    visibility,
    status,
    created_at AS createdAt
`;

export async function insertMedia(
    input,
    executor,
) {
    await executeMutation(
        `INSERT INTO media (
            public_id,
            uploaded_by_admin_id,
            storage_provider,
            storage_key,
            original_filename,
            mime_type,
            size_bytes,
            checksum,
            width,
            height,
            alt_text,
            caption,
            visibility,
            status
        ) VALUES (
            ?, ?, 'local', ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, 'active'
        )`,
        [
            input.publicId,
            input.administratorId,
            input.storageKey,
            input.originalFilename,
            input.mimeType,
            input.sizeBytes,
            input.checksum,
            input.width,
            input.height,
            input.altText ?? null,
            input.caption ?? null,
            input.visibility,
        ],
        executor,
    );

    return findMedia(input.publicId, executor);
}

export function findMedia(publicId, executor) {
    return queryOne(
        `SELECT ${fields}
         FROM media
         WHERE public_id = ?
           AND archived_at IS NULL`,
        [publicId],
        executor,
    );
}

export async function listMedia({
    page,
    limit,
    visibility,
}) {
    const conditions = [
        'archived_at IS NULL',
        'uploaded_by_client_id IS NULL',
        "status = 'active'",
    ];

    const parameters = [];

    if (visibility) {
        conditions.push('visibility = ?');
        parameters.push(visibility);
    }

    const where = conditions.join(' AND ');

    const [items, count] = await Promise.all([
        queryRows(
            `SELECT ${fields}
             FROM media
             WHERE ${where}
             ORDER BY id DESC
             LIMIT ? OFFSET ?`,
            [
                ...parameters,
                limit,
                (page - 1) * limit,
            ],
        ),

        queryOne(
            `SELECT COUNT(*) AS total
             FROM media
             WHERE ${where}`,
            parameters,
        ),
    ]);

    return {
        items,
        total: Number(count.total),
    };
}

export function findPublicMediaFile(publicId) {
    return queryOne(
        `SELECT
            storage_key AS storageKey,
            mime_type AS mimeType
         FROM media
         WHERE public_id = ?
           AND storage_provider = 'local'
           AND visibility = 'public'
           AND status = 'active'
           AND uploaded_by_client_id IS NULL
           AND archived_at IS NULL
           AND mime_type IN (
               'image/jpeg',
               'image/png',
               'image/webp'
           )`,
        [publicId],
    );
}

export function findManagedMediaFile(publicId) {
    return queryOne(
        `SELECT
            storage_key AS storageKey,
            mime_type AS mimeType
         FROM media
         WHERE public_id = ?
           AND storage_provider = 'local'
           AND status = 'active'
           AND uploaded_by_client_id IS NULL
           AND archived_at IS NULL
           AND mime_type IN (
               'image/jpeg',
               'image/png',
               'image/webp'
           )`,
        [publicId],
    );
}