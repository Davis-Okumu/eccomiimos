import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

function requireExecutor(executor) {
    if (!executor || typeof executor.execute !== 'function') {
        throw new TypeError('Transaction executor required.');
    }
}

function assertOne(result) {
    if (result.affectedRows !== 1) {
        throw new Error('Expected exactly one affected row.');
    }
}

const projection = `
    m.public_id AS media_id,
    pm.media_role,
    pm.sort_order,
    pm.is_primary,
    m.mime_type,
    CAST(m.size_bytes AS CHAR) AS size_bytes,
    m.width,
    m.height,
    m.alt_text,
    m.caption,
    m.visibility,
    m.status,
    m.archived_at
`;

export function listPropertyMediaAssociations(
    propertyId,
    executor,
) {
    return queryRows(
        `SELECT ${projection}
         FROM property_media pm
         INNER JOIN media m ON m.id = pm.media_id
         WHERE pm.property_id = ?
         ORDER BY pm.sort_order, pm.id
         LIMIT 101`,
        [propertyId],
        executor,
    );
}

export function lockPropertyMediaAsset(
    mediaPublicId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT CAST(id AS CHAR) AS id,
                public_id,
                mime_type,
                visibility,
                status,
                archived_at,
                CAST(size_bytes AS CHAR) AS size_bytes,
                CAST(uploaded_by_admin_id AS CHAR)
                    AS uploaded_by_admin_id,
                CAST(uploaded_by_client_id AS CHAR)
                    AS uploaded_by_client_id
         FROM media
         WHERE public_id = ?
         FOR UPDATE`,
        [mediaPublicId],
        executor,
    );
}

export async function replacePropertyMediaAssociations(
    propertyId,
    attachments,
    executor,
) {
    requireExecutor(executor);

    if (
        !Array.isArray(attachments) ||
        attachments.length > 100
    ) {
        throw new TypeError('Invalid attachment collection.');
    }

    // Remove associations only.
    // Never delete the underlying media record or stored file.
    await executeMutation(
        `DELETE FROM property_media
         WHERE property_id = ?`,
        [propertyId],
        executor,
    );

    for (const [index, attachment] of attachments.entries()) {
        assertOne(await executeMutation(
            `INSERT INTO property_media (
                property_id,
                media_id,
                media_role,
                sort_order,
                is_primary
             ) VALUES (?, ?, ?, ?, ?)`,
            [
                propertyId,
                attachment.internalMediaId,
                attachment.role,
                index,
                attachment.isPrimary ? 1 : 0,
            ],
            executor,
        ));
    }
}

export async function incrementPropertyMediaVersion({
    propertyId,
    expectedVersion,
    administratorId,
}, executor) {
    requireExecutor(executor);

    assertOne(await executeMutation(
        `UPDATE properties
         SET row_version = row_version + 1,
             updated_by_admin_id = ?
         WHERE id = ?
           AND row_version = ?
           AND status = 'draft'
           AND visibility = 'private'
           AND archived_at IS NULL`,
        [
            administratorId,
            propertyId,
            expectedVersion,
        ],
        executor,
    ));
}

export function listPublicPropertyMediaAssociations(
    propertyPublicId,
    executor,
) {
    return queryRows(
        `SELECT
            m.public_id AS media_id,
            pm.media_role,
            pm.sort_order,
            pm.is_primary,
            m.mime_type,
            m.width,
            m.height,
            m.alt_text,
            m.caption
         FROM properties p
         INNER JOIN property_media pm
            ON pm.property_id = p.id
         INNER JOIN media m
            ON m.id = pm.media_id
         WHERE p.public_id = ?
           AND p.status = 'available'
           AND p.visibility = 'public'
           AND p.published_at IS NOT NULL
           AND p.published_at <= UTC_TIMESTAMP(6)
           AND p.archived_at IS NULL
           AND m.visibility = 'public'
           AND m.status = 'active'
           AND m.archived_at IS NULL
           AND m.uploaded_by_client_id IS NULL
           AND pm.media_role IN (
               'gallery',
               'floor_plan',
               'brochure',
               'video'
           )
         ORDER BY pm.sort_order, pm.id
         LIMIT 100`,
        [propertyPublicId],
        executor,
    );
}
