import {
    Router,
    z,
    uuid,
    slug,
    text,
    optionalText,
    contentBody,
    seoFields,
    resolveCategory,
    resolvePublicMedia,
    queryOne,
    invalid,
} from '../pages/content.shared.js';

import {
    createContentRouters,
} from '../pages/content.service.js';

import {
    createCategoryRouters,
} from './content-categories.js';

const schema = z.object({
    title: text(255),
    slug,
    excerpt: optionalText(10000),
    body: contentBody,
    categoryPublicId: uuid.nullable().optional(),
    coverMediaPublicId: uuid.nullable().optional(),
    is_featured: z.boolean().optional(),
    ...seoFields,
}).strict();

async function prepare(
    input,
    auth,
    connection,
    creating,
) {
    const {
        categoryPublicId,
        coverMediaPublicId,
        ...data
    } = input;

    if (categoryPublicId !== undefined) {
        data.category_id = categoryPublicId
            ? (await resolveCategory(
                'blog_categories',
                categoryPublicId,
                connection,
            )).id
            : null;
    }

    if (coverMediaPublicId !== undefined) {
        data.cover_media_id = coverMediaPublicId
            ? (await resolvePublicMedia(
                coverMediaPublicId,
                connection,
            )).id
            : null;
    }

    if (creating) {
        data.author_admin_id = auth.actorId;
    }

    return data;
}

async function validatePublication(row, connection) {
    const post = await queryOne(
        `SELECT title, body, category_id, cover_media_id
         FROM blog_posts
         WHERE id = ?`,
        [row.id],
        connection,
    );

    if (!post?.title?.trim() || !post?.body?.trim()) {
        invalid('body');
    }

    if (post.category_id) {
        const category = await queryOne(
            `SELECT id
             FROM blog_categories
             WHERE id = ? AND is_active = 1
             FOR UPDATE`,
            [post.category_id],
            connection,
        );

        if (!category) {
            invalid('categoryPublicId');
        }
    }

    if (post.cover_media_id) {
        const media = await queryOne(
            `SELECT id
             FROM media
             WHERE id = ?
               AND visibility = 'public'
               AND status = 'active'
               AND archived_at IS NULL
               AND uploaded_by_client_id IS NULL
               AND storage_provider = 'local'
               AND mime_type IN (
                   'image/jpeg', 'image/png', 'image/webp'
               )
             FOR UPDATE`,
            [post.cover_media_id],
            connection,
        );

        if (!media) {
            invalid('coverMediaPublicId');
        }
    }
}

function build() {
    const content = createContentRouters({
        resource: 'blog',
        schema,
        prepare,
        validatePublication,
        usesSlug: true,
    });

    const categories = createCategoryRouters('blog');

    const admin = Router();
    const publicRouter = Router();

    // Category management uses the same administrator guards
    // as the main content module.
    admin.use('/categories', contentCategoryGuard(categories.admin));
    admin.use('/', content.admin);

    publicRouter.use('/categories', categories.public);
    publicRouter.use('/', content.public);

    return { admin, public: publicRouter };
}

import { adminGuard } from '../pages/content.shared.js';

function contentCategoryGuard(router) {
    const guarded = Router();
    adminGuard(guarded);
    guarded.use(router);
    return guarded;
}

export function createAdminBlogRouter() {
    return build().admin;
}

export function createPublicBlogRouter() {
    return build().public;
}
