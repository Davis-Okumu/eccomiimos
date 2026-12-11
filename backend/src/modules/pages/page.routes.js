import {
    z,
    slug,
    text,
    contentBody,
    seoFields,
    queryOne,
    invalid,
} from './content.shared.js';

import {
    createContentRouters,
} from './content.service.js';

const schema = z.object({
    title: text(255),
    slug,
    page_type: z.enum([
        'standard',
        'landing',
        'legal',
    ]).optional(),
    body: contentBody,
    ...seoFields,
}).strict();

async function prepare(input, auth, connection, creating) {
    return creating
        ? { page_type: 'standard', ...input }
        : input;
}

async function validatePublication(row, connection) {
    const page = await queryOne(
        `SELECT title, body
         FROM pages
         WHERE id = ?`,
        [row.id],
        connection,
    );

    if (!page?.title?.trim() || !page?.body?.trim()) {
        invalid('body');
    }
}

function build() {
    return createContentRouters({
        resource: 'pages',
        schema,
        prepare,
        validatePublication,
        usesSlug: true,
    });
}

export function createAdminPagesRouter() {
    return build().admin;
}

export function createPublicPagesRouter() {
    return build().public;
}
