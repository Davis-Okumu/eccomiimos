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

export function lockLifecycleProperty(publicId, executor) {
    requireExecutor(executor);

    return queryOne(
        `SELECT
            CAST(p.id AS CHAR) AS id,
            p.public_id,
            p.title,
            p.slug,
            p.description,
            p.property_type_id,
            p.location_id,
            p.listing_type,
            p.status,
            p.visibility,
            p.currency,
            p.asking_price,
            p.minimum_price,
            p.price_on_request,
            p.rental_period,
            p.published_at,
            p.archived_at,
            CAST(p.row_version AS CHAR) AS row_version
         FROM properties p
         WHERE p.public_id = ?
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function lockPublicationCatalogue(
    property,
    executor,
) {
    requireExecutor(executor);

    const type = await queryOne(
        `SELECT id, is_active
         FROM property_types
         WHERE id = ?
         FOR UPDATE`,
        [property.property_type_id],
        executor,
    );

    const location = await queryOne(
        `SELECT id, is_active
         FROM locations
         WHERE id = ?
         FOR UPDATE`,
        [property.location_id],
        executor,
    );

    return { type, location };
}

export function lockPublicationMedia(propertyId, executor) {
    requireExecutor(executor);

    return queryRows(
        `SELECT
            m.public_id AS media_id,
            pm.media_role,
            pm.is_primary,
            m.mime_type,
            m.visibility,
            m.status,
            m.archived_at,
            CAST(m.size_bytes AS CHAR) AS size_bytes,
            CAST(m.uploaded_by_admin_id AS CHAR)
                AS uploaded_by_admin_id,
            CAST(m.uploaded_by_client_id AS CHAR)
                AS uploaded_by_client_id
         FROM property_media pm
         JOIN media m ON m.id = pm.media_id
         WHERE pm.property_id = ?
         ORDER BY m.id, pm.id
         LIMIT 101
         FOR UPDATE`,
        [propertyId],
        executor,
    );
}

export async function persistPropertyPublication({
    propertyId,
    expectedVersion,
    administratorId,
    currentStatus,
    currentVisibility,
}, executor) {
    requireExecutor(executor);

    const result = await executeMutation(
        `UPDATE properties
         SET status = 'available',
             visibility = 'public',
             published_at = UTC_TIMESTAMP(6),
             updated_by_admin_id = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = ?
           AND visibility = ?
           AND archived_at IS NULL`,
        [
            administratorId,
            propertyId,
            expectedVersion,
            currentStatus,
            currentVisibility,
        ],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error('Publication concurrency conflict.');
    }
}

export async function persistPropertyUnpublication({
    propertyId,
    expectedVersion,
    administratorId,
}, executor) {
    requireExecutor(executor);

    const result = await executeMutation(
        `UPDATE properties
         SET visibility = 'private',
             updated_by_admin_id = ?,
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'available'
           AND visibility = 'public'
           AND archived_at IS NULL`,
        [
            administratorId,
            propertyId,
            expectedVersion,
        ],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error('Unpublication concurrency conflict.');
    }
}
