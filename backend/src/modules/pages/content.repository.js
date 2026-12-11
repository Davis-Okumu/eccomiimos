import {
    queryOne,
    executeMutation,
    randomUUID,
    required,
    paginate,
} from './content.shared.js';

const definitions = Object.freeze({
    blog: {
        table: 'blog_posts',
        fields: [
            'title', 'slug', 'excerpt', 'body',
            'seo_title', 'seo_description',
            'is_featured', 'category_id',
            'cover_media_id', 'author_admin_id',
        ],
        projection: `
            t.public_id AS publicId,
            t.title,
            t.slug,
            t.excerpt,
            t.body,
            t.seo_title AS seoTitle,
            t.seo_description AS seoDescription,
            t.is_featured AS isFeatured,
            c.public_id AS categoryPublicId,
            c.name AS categoryName,
            m.public_id AS coverMediaPublicId,
            t.status,
            t.published_at AS publishedAt,
            t.created_at AS createdAt,
            t.updated_at AS updatedAt
        `,
        joins: `
            LEFT JOIN blog_categories c
                ON c.id = t.category_id
            LEFT JOIN media m
                ON m.id = t.cover_media_id
               AND m.visibility = 'public'
               AND m.status = 'active'
               AND m.archived_at IS NULL
               AND m.uploaded_by_client_id IS NULL
        `,
        publicFilter: `
            t.status = 'published'
            AND t.published_at <= UTC_TIMESTAMP(6)
            AND t.archived_at IS NULL
            AND (
                t.category_id IS NULL
                OR c.is_active = 1
            )
        `,
        order: 't.published_at DESC, t.id DESC',
        versioned: true,
        archivedAt: true,
        slug: true,
    },

    pages: {
        table: 'pages',
        fields: [
            'title', 'slug', 'page_type', 'body',
            'seo_title', 'seo_description',
        ],
        projection: `
            t.public_id AS publicId,
            t.title,
            t.slug,
            t.page_type AS pageType,
            t.body,
            t.seo_title AS seoTitle,
            t.seo_description AS seoDescription,
            t.status,
            t.published_at AS publishedAt,
            t.created_at AS createdAt,
            t.updated_at AS updatedAt
        `,
        joins: '',
        publicFilter: `
            t.status = 'published'
            AND t.published_at <= UTC_TIMESTAMP(6)
        `,
        order: 't.title ASC, t.id ASC',
        versioned: true,
        slug: true,
    },

    faqs: {
        table: 'faqs',
        fields: [
            'category_id', 'question',
            'answer', 'sort_order',
        ],
        projection: `
            t.public_id AS publicId,
            c.public_id AS categoryPublicId,
            c.name AS categoryName,
            t.question,
            t.answer,
            t.sort_order AS sortOrder,
            t.status,
            t.published_at AS publishedAt,
            t.created_at AS createdAt,
            t.updated_at AS updatedAt
        `,
        joins: `
            INNER JOIN faq_categories c
                ON c.id = t.category_id
        `,
        publicFilter: `
            t.status = 'published'
            AND t.published_at <= UTC_TIMESTAMP(6)
            AND c.is_active = 1
        `,
        order: 'c.sort_order ASC, t.sort_order ASC, t.id ASC',
    },

    testimonials: {
        table: 'testimonials',
        fields: [
            'display_name', 'display_title',
            'body', 'rating', 'is_featured',
            'media_id',
        ],
        projection: `
            t.public_id AS publicId,
            t.display_name AS displayName,
            t.display_title AS displayTitle,
            t.body,
            t.rating,
            t.is_featured AS isFeatured,
            m.public_id AS mediaPublicId,
            t.status,
            t.published_at AS publishedAt,
            t.created_at AS createdAt,
            t.updated_at AS updatedAt
        `,
        joins: `
            LEFT JOIN media m
                ON m.id = t.media_id
               AND m.visibility = 'public'
               AND m.status = 'active'
               AND m.archived_at IS NULL
               AND m.uploaded_by_client_id IS NULL
        `,
        publicFilter: `
            t.status = 'published'
            AND t.consent_at IS NOT NULL
            AND t.published_at <= UTC_TIMESTAMP(6)
        `,
        order: 't.is_featured DESC, t.published_at DESC, t.id DESC',
        consent: true,
    },
});

function definition(resource) {
    if (!Object.hasOwn(definitions, resource)) {
        throw new TypeError('Unknown content resource.');
    }

    return definitions[resource];
}

function validateFields(config, data) {
    for (const field of Object.keys(data)) {
        if (!config.fields.includes(field)) {
            throw new TypeError('Unsupported content field.');
        }
    }
}

export function listContent(
    resource,
    query,
    publicOnly = false,
) {
    const config = definition(resource);

    const filter = publicOnly
        ? config.publicFilter
        : '1 = 1';

    const from = `
        FROM ${config.table} t
        ${config.joins}
        WHERE ${filter}
    `;

    return paginate(
        `SELECT ${config.projection}
         ${from}
         ORDER BY ${config.order}`,
        `SELECT COUNT(*) AS total ${from}`,
        [],
        query,
    );
}

export function findContent(
    resource,
    identifier,
    publicOnly = false,
    connection,
) {
    const config = definition(resource);

    const column = publicOnly && config.slug
        ? 'slug'
        : 'public_id';

    const filter = publicOnly
        ? `AND (${config.publicFilter})`
        : '';

    return queryOne(
        `SELECT ${config.projection}
         FROM ${config.table} t
         ${config.joins}
         WHERE t.${column} = ?
         ${filter}`,
        [identifier],
        connection,
    );
}

export function lockContent(
    resource,
    publicId,
    connection,
) {
    const config = definition(resource);

    const consent = config.consent
        ? ', consent_at'
        : '';

    return queryOne(
        `SELECT id, public_id, status,
                published_at ${consent}
         FROM ${config.table}
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        connection,
    );
}

export async function insertContent(
    resource,
    data,
    connection,
) {
    const config = definition(resource);

    validateFields(config, data);

    const id = randomUUID();

    const values = {
        public_id: id,
        ...data,
        status: 'draft',
    };

    const columns = Object.keys(values);

    await executeMutation(
        `INSERT INTO ${config.table}
         (${columns.join(', ')})
         VALUES (${columns.map(() => '?').join(', ')})`,
        Object.values(values),
        connection,
    );

    return id;
}

export async function updateContent(
    resource,
    id,
    data,
    connection,
) {
    const config = definition(resource);

    validateFields(config, data);

    const entries = Object.entries(data);

    if (!entries.length) {
        return;
    }

    const assignments = entries.map(
        ([key]) => `${key} = ?`,
    );

    if (config.versioned) {
        assignments.push('row_version = row_version + 1');
    }

    await executeMutation(
        `UPDATE ${config.table}
         SET ${assignments.join(', ')}
         WHERE id = ?`,
        [...entries.map(([, value]) => value), id],
        connection,
    );
}

export async function updatePublication(
    resource,
    row,
    status,
    administratorId,
    connection,
) {
    const config = definition(resource);

    const assignments = [
        'status = ?',
        status === 'published'
            ? 'published_at = UTC_TIMESTAMP(6)'
            : 'published_at = NULL',
    ];

    const parameters = [status];

    if (config.archivedAt) {
        assignments.push(
            status === 'archived'
                ? 'archived_at = UTC_TIMESTAMP(6)'
                : 'archived_at = NULL',
        );
    }

    if (config.versioned) {
        assignments.push('row_version = row_version + 1');
    }

    if (config.consent) {
        assignments.push('moderated_by_admin_id = ?');
        parameters.push(administratorId);
    }

    parameters.push(row.id);

    await executeMutation(
        `UPDATE ${config.table}
         SET ${assignments.join(', ')}
         WHERE id = ?`,
        parameters,
        connection,
    );
}

export async function recordTestimonialConsent(
    id,
    consent,
    connection,
) {
    await executeMutation(
        `UPDATE testimonials
         SET consent_at = ${
             consent ? 'UTC_TIMESTAMP(6)' : 'NULL'
         }
         WHERE id = ?`,
        [id],
        connection,
    );
}

export async function getRequiredContent(
    resource,
    publicId,
    publicOnly = false,
    connection,
) {
    return required(await findContent(
        resource,
        publicId,
        publicOnly,
        connection,
    ));
}
