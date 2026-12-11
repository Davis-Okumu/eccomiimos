import {
    Router,
    z,
    uuid,
    text,
    contentBody,
    sortOrder,
    resolveCategory,
    queryOne,
    invalid,
    adminGuard,
} from '../pages/content.shared.js';

import {
    createContentRouters,
} from '../pages/content.service.js';

import {
    createCategoryRouters,
} from '../blog/content-categories.js';

const schema = z.object({
    categoryPublicId: uuid,
    question: text(500),
    answer: contentBody,
    sort_order: sortOrder.optional(),
}).strict();

async function prepare(input, auth, connection) {
    const { categoryPublicId, ...data } = input;

    if (categoryPublicId !== undefined) {
        data.category_id = (await resolveCategory(
            'faq_categories',
            categoryPublicId,
            connection,
        )).id;
    }

    return data;
}

async function validatePublication(row, connection) {
    const faq = await queryOne(
        `SELECT category_id, question, answer
         FROM faqs
         WHERE id = ?`,
        [row.id],
        connection,
    );

    if (!faq?.question?.trim() || !faq?.answer?.trim()) {
        invalid('answer');
    }

    const category = await queryOne(
        `SELECT id
         FROM faq_categories
         WHERE id = ?
           AND is_active = 1
         FOR UPDATE`,
        [faq.category_id],
        connection,
    );

    if (!category) {
        invalid('categoryPublicId');
    }
}

function build() {
    const content = createContentRouters({
        resource: 'faqs',
        schema,
        prepare,
        validatePublication,
    });

    const categories = createCategoryRouters('faqs');

    const admin = Router();
    const publicRouter = Router();

    adminGuard(admin);

    admin.use('/categories', categories.admin);
    admin.use('/', content.admin);

    publicRouter.use('/categories', categories.public);
    publicRouter.use('/', content.public);

    return {
        admin,
        public: publicRouter,
    };
}

export function createAdminFaqsRouter() {
    return build().admin;
}

export function createPublicFaqsRouter() {
    return build().public;
}
