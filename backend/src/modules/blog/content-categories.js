import {
    Router,
    z,
    randomUUID,
    queryRows,
    queryOne,
    executeMutation,
    withTransaction,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    categorySchema,
    sortOrder,
    optionalText,
    parse,
    partial,
    publicId,
    required,
    audit,
} from '../pages/content.shared.js';

export function createCategoryRouters(resource) {
    if (!['blog', 'faqs'].includes(resource)) {
        throw new TypeError('Unsupported category resource.');
    }

    const faq = resource === 'faqs';

    const table = faq
        ? 'faq_categories'
        : 'blog_categories';

    const schema = categorySchema.extend(
        faq
            ? { sort_order: sortOrder.optional() }
            : { description: optionalText(10000) },
    ).strict();

    const admin = Router();
    const publicRouter = Router();

    const projection = `
        public_id AS publicId,
        name,
        slug,
        ${faq ? 'sort_order AS sortOrder' : 'description'},
        is_active AS isActive
    `;

    const order = faq
        ? 'sort_order, name'
        : 'name';

    admin.get(
        '/',
        requirePermission(resource, 'read'),
        async (req, res) => sendSuccess(
            res,
            await queryRows(
                `SELECT ${projection}
                 FROM ${table}
                 ORDER BY ${order}
                 LIMIT 500`,
            ),
        ),
    );

    publicRouter.get(
        '/',
        async (req, res) => sendSuccess(
            res,
            await queryRows(
                `SELECT ${projection}
                 FROM ${table}
                 WHERE is_active = 1
                 ORDER BY ${order}
                 LIMIT 500`,
            ),
        ),
    );

    admin.post(
        '/',
        requirePermission(resource, 'create'),
        requireJson,
        async (req, res) => {
            const input = parse(schema, req.body);
            const id = randomUUID();

            await withTransaction(async connection => {
                const data = {
                    public_id: id,
                    ...input,
                };

                const columns = Object.keys(data);

                await executeMutation(
                    `INSERT INTO ${table}
                     (${columns.join(', ')})
                     VALUES (${columns.map(() => '?').join(', ')})`,
                    Object.values(data),
                    connection,
                );

                await audit(
                    connection,
                    req.auth,
                    resource,
                    id,
                    'create',
                );
            });

            return sendCreated(res, {
                publicId: id,
                ...input,
            });
        },
    );

    admin.patch(
        '/:publicId',
        requirePermission(resource, 'update'),
        requireJson,
        async (req, res) => {
            const id = publicId(req);
            const input = parse(partial(schema), req.body);

            await withTransaction(async connection => {
                required(await queryOne(
                    `SELECT id
                     FROM ${table}
                     WHERE public_id = ?
                     FOR UPDATE`,
                    [id],
                    connection,
                ));

                const columns = Object.keys(input);

                await executeMutation(
                    `UPDATE ${table}
                     SET ${columns.map(
                         key => `${key} = ?`,
                     ).join(', ')}
                     WHERE public_id = ?`,
                    [...Object.values(input), id],
                    connection,
                );

                await audit(
                    connection,
                    req.auth,
                    resource,
                    id,
                    'update',
                );
            });

            return sendSuccess(res, {
                publicId: id,
                ...input,
            });
        },
    );

    function activation(active) {
        return async (req, res) => {
            const id = publicId(req);

            await withTransaction(async connection => {
                required(await queryOne(
                    `SELECT id
                     FROM ${table}
                     WHERE public_id = ?
                     FOR UPDATE`,
                    [id],
                    connection,
                ));

                await executeMutation(
                    `UPDATE ${table}
                     SET is_active = ?
                     WHERE public_id = ?`,
                    [active ? 1 : 0, id],
                    connection,
                );

                await audit(
                    connection,
                    req.auth,
                    resource,
                    id,
                    active ? 'restore' : 'archive',
                );
            });

            return sendSuccess(res, {
                publicId: id,
                isActive: active,
            });
        };
    }

    admin.post(
        '/:publicId/archive',
        requirePermission(resource, 'archive'),
        activation(false),
    );

    admin.post(
        '/:publicId/restore',
        requirePermission(resource, 'restore'),
        activation(true),
    );

    return {
        admin,
        public: publicRouter,
    };
}
