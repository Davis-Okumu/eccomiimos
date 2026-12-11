import {
    randomUUID,
    queryOne,
    executeMutation,
    withTransaction,
    required,
    audit,
    resolvePublicMedia,
} from '../construction/construction.shared.js';

import {
    findService,
    lockService,
} from './service.repository.js';

export function saveCategory(input, auth, publicId = null) {
    return withTransaction(async connection => {
        const id = publicId ?? randomUUID();

        if (publicId) {
            required(await queryOne(
                `SELECT id FROM service_categories
                 WHERE public_id = ? FOR UPDATE`,
                [id],
                connection,
            ));

            await executeMutation(
                `UPDATE service_categories
                 SET name = ?, slug = ?,
                     description = ?, sort_order = ?
                 WHERE public_id = ?`,
                [
                    input.name,
                    input.slug,
                    input.description ?? null,
                    input.sortOrder,
                    id,
                ],
                connection,
            );
        } else {
            await executeMutation(
                `INSERT INTO service_categories (
                    public_id, name, slug,
                    description, sort_order
                 ) VALUES (?, ?, ?, ?, ?)`,
                [
                    id,
                    input.name,
                    input.slug,
                    input.description ?? null,
                    input.sortOrder,
                ],
                connection,
            );
        }

        await audit(
            connection, auth, 'services', id,
            publicId ? 'update' : 'create',
        );

        return { publicId: id };
    });
}

export function saveService(input, auth, publicId = null) {
    return withTransaction(async connection => {
        const id = publicId ?? randomUUID();

        if (publicId) {
            required(await lockService(id, connection));
        }

        const category = required(await queryOne(
            `SELECT id FROM service_categories
             WHERE public_id = ?
               AND is_active = 1
             FOR UPDATE`,
            [input.categoryPublicId],
            connection,
        ));

        const media = input.coverMediaPublicId
            ? await resolvePublicMedia(
                input.coverMediaPublicId,
                connection,
            )
            : null;

        const values = [
            category.id,
            media?.id ?? null,
            input.name,
            input.slug,
            input.summary ?? null,
            input.description ?? null,
            input.startingPrice ?? null,
            input.currency,
            input.pricingType,
            input.estimatedDurationDays ?? null,
            Number(input.isFeatured),
            input.seoTitle ?? null,
            input.seoDescription ?? null,
        ];

        if (publicId) {
            await executeMutation(
                `UPDATE services SET
                    category_id = ?,
                    cover_media_id = ?,
                    name = ?, slug = ?,
                    summary = ?, description = ?,
                    starting_price = ?, currency = ?,
                    pricing_type = ?,
                    estimated_duration_days = ?,
                    is_featured = ?,
                    seo_title = ?,
                    seo_description = ?
                 WHERE public_id = ?`,
                [...values, id],
                connection,
            );
        } else {
            await executeMutation(
                `INSERT INTO services (
                    category_id, cover_media_id,
                    name, slug, summary, description,
                    starting_price, currency, pricing_type,
                    estimated_duration_days, is_featured,
                    seo_title, seo_description, public_id
                 ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                 )`,
                [...values, id],
                connection,
            );
        }

        await audit(
            connection, auth, 'services', id,
            publicId ? 'update' : 'create',
        );

        return findService(id, false, connection);
    });
}

export function publishService(publicId, published, auth) {
    return withTransaction(async connection => {
        required(await lockService(publicId, connection));

        await executeMutation(
            `UPDATE services
             SET status = ?,
                 published_at = ${
                     published ? 'UTC_TIMESTAMP(6)' : 'NULL'
                 }
             WHERE public_id = ?`,
            [published ? 'published' : 'draft', publicId],
            connection,
        );

        await audit(
            connection, auth, 'services', publicId, 'publish',
        );

        return findService(publicId, false, connection);
    });
}

export function archiveService(publicId, auth) {
    return withTransaction(async connection => {
        required(await lockService(publicId, connection));

        await executeMutation(
            `UPDATE services
             SET status = 'archived',
                 archived_at = UTC_TIMESTAMP(6),
                 published_at = NULL
             WHERE public_id = ?`,
            [publicId],
            connection,
        );

        await audit(
            connection, auth, 'services', publicId, 'archive',
        );

        return { publicId, archived: true };
    });
}
