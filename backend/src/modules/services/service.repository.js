import {
    queryRows,
    queryOne,
    paginate,
} from '../construction/construction.shared.js';

const fields = `
    s.public_id AS publicId,
    s.name,
    s.slug,
    s.summary,
    s.description,
    s.starting_price AS startingPrice,
    s.currency,
    s.pricing_type AS pricingType,
    s.estimated_duration_days AS estimatedDurationDays,
    s.status,
    s.is_featured AS isFeatured,
    s.seo_title AS seoTitle,
    s.seo_description AS seoDescription,
    s.published_at AS publishedAt,
    c.public_id AS categoryPublicId,
    c.name AS categoryName,
    c.slug AS categorySlug,
    m.public_id AS coverMediaPublicId
`;

const joins = `
    FROM services s
    JOIN service_categories c ON c.id = s.category_id
    LEFT JOIN media m
        ON m.id = s.cover_media_id
        AND m.visibility = 'public'
        AND m.status = 'active'
        AND m.archived_at IS NULL
        AND m.uploaded_by_client_id IS NULL
        AND m.storage_provider = 'local'
        AND m.mime_type IN (
            'image/jpeg', 'image/png', 'image/webp'
        )
`;

export function listCategories(publicOnly = true) {
    return queryRows(
        `SELECT public_id AS publicId,
                name, slug, description,
                sort_order AS sortOrder,
                is_active AS isActive
         FROM service_categories
         ${publicOnly ? 'WHERE is_active = 1' : ''}
         ORDER BY sort_order, name`,
    );
}

export function listServices(query, publicOnly = true) {
    const conditions = ['s.archived_at IS NULL'];
    const parameters = [];

    if (publicOnly) {
        conditions.push(
            "s.status = 'published'",
            's.published_at <= UTC_TIMESTAMP(6)',
            'c.is_active = 1',
        );
    }

    if (query.category) {
        conditions.push('c.slug = ?');
        parameters.push(query.category);
    }

    if (query.featured !== undefined) {
        conditions.push('s.is_featured = ?');
        parameters.push(Number(query.featured === 'true'));
    }

    if (query.search) {
        conditions.push('s.name LIKE ?');
        parameters.push(`%${query.search}%`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    return paginate(
        `SELECT ${fields} ${joins} ${where}
         ORDER BY s.is_featured DESC, s.id DESC`,
        `SELECT COUNT(*) AS total ${joins} ${where}`,
        parameters,
        query,
    );
}

export function findService(
    identifier,
    publicOnly = true,
    connection,
) {
    return queryOne(
        `SELECT ${fields}
         ${joins}
         WHERE ${publicOnly ? 's.slug' : 's.public_id'} = ?
           AND s.archived_at IS NULL
           ${publicOnly ? `
               AND s.status = 'published'
               AND s.published_at <= UTC_TIMESTAMP(6)
               AND c.is_active = 1
           ` : ''}`,
        [identifier],
        connection,
    );
}

export function lockService(publicId, connection) {
    return queryOne(
        `SELECT id, status
         FROM services
         WHERE public_id = ?
           AND archived_at IS NULL
         FOR UPDATE`,
        [publicId],
        connection,
    );
}
