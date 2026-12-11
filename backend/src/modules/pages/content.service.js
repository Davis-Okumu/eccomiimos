import {
    Router,
    z,
    slug,
    uuid,
    parse,
    invalid,
    required,
    publicId,
    pageSchema,
    publicationSchema,
    partial,
    withTransaction,
    requirePermission,
    requireJson,
    adminGuard,
    sendSuccess,
    sendCreated,
    sendList,
    audit,
} from './content.shared.js';

import {
    listContent,
    lockContent,
    insertContent,
    updateContent,
    updatePublication,
    recordTestimonialConsent,
    getRequiredContent,
} from './content.repository.js';

const transitions = Object.freeze({
    draft: ['published', 'archived'],
    pending: ['published', 'archived', 'draft'],
    published: ['draft', 'archived'],
    archived: ['draft'],
});

export function createContentRouters({
    resource,
    schema,
    prepare,
    validatePublication,
    usesSlug = false,
}) {
    const admin = Router();
    const publicRouter = Router();

    adminGuard(admin);

    admin.get(
        '/',
        requirePermission(resource, 'read'),
        async (req, res) => sendList(
            res,
            listContent(
                resource,
                parse(pageSchema, req.query),
            ),
        ),
    );

    admin.get(
        '/:publicId',
        requirePermission(resource, 'read'),
        async (req, res) => sendSuccess(
            res,
            await getRequiredContent(
                resource,
                publicId(req),
            ),
        ),
    );

    admin.post(
        '/',
        requirePermission(resource, 'create'),
        requireJson,
        async (req, res) => {
            const input = parse(schema, req.body);

            const result = await withTransaction(
                async connection => {
                    const data = await prepare(
                        input,
                        req.auth,
                        connection,
                        true,
                    );

                    const id = await insertContent(
                        resource,
                        data,
                        connection,
                    );

                    await audit(
                        connection,
                        req.auth,
                        resource,
                        id,
                        'create',
                    );

                    return getRequiredContent(
                        resource,
                        id,
                        false,
                        connection,
                    );
                },
            );

            return sendCreated(res, result);
        },
    );

    admin.patch(
        '/:publicId',
        requirePermission(resource, 'update'),
        requireJson,
        async (req, res) => {
            const id = publicId(req);
            const input = parse(partial(schema), req.body);

            const result = await withTransaction(
                async connection => {
                    const row = required(await lockContent(
                        resource,
                        id,
                        connection,
                    ));

                    // Published content must be unpublished
                    // before its body can be edited.
                    if (!['draft', 'pending'].includes(row.status)) {
                        invalid('status');
                    }

                    const data = await prepare(
                        input,
                        req.auth,
                        connection,
                        false,
                    );

                    await updateContent(
                        resource,
                        row.id,
                        data,
                        connection,
                    );

                    await audit(
                        connection,
                        req.auth,
                        resource,
                        id,
                        'update',
                    );

                    return getRequiredContent(
                        resource,
                        id,
                        false,
                        connection,
                    );
                },
            );

            return sendSuccess(res, result);
        },
    );

    function publicationHandler(target, action) {
        return [
            requirePermission(resource, action),
            async (req, res) => {
                const id = publicId(req);

                const result = await withTransaction(
                    async connection => {
                        const row = required(await lockContent(
                            resource,
                            id,
                            connection,
                        ));

                        if (row.status === target) {
                            return getRequiredContent(
                                resource,
                                id,
                                false,
                                connection,
                            );
                        }

                        if (
                            !transitions[row.status]?.includes(target)
                        ) {
                            invalid('status');
                        }

                        if (
                            action === 'restore' &&
                            row.status !== 'archived'
                        ) {
                            invalid('status');
                        }

                        if (
                            action === 'publish' &&
                            row.status === 'archived'
                        ) {
                            invalid('status');
                        }

                        if (
                            target === 'published' &&
                            validatePublication
                        ) {
                            await validatePublication(
                                row,
                                connection,
                            );
                        }

                        await updatePublication(
                            resource,
                            row,
                            target,
                            req.auth.actorId,
                            connection,
                        );

                        await audit(
                            connection,
                            req.auth,
                            resource,
                            id,
                            action,
                        );

                        return getRequiredContent(
                            resource,
                            id,
                            false,
                            connection,
                        );
                    },
                );

                return sendSuccess(res, result);
            },
        ];
    }

    admin.post(
        '/:publicId/publish',
        ...publicationHandler('published', 'publish'),
    );

    admin.post(
        '/:publicId/unpublish',
        ...publicationHandler('draft', 'publish'),
    );

    admin.post(
        '/:publicId/archive',
        ...publicationHandler('archived', 'archive'),
    );

    admin.post(
        '/:publicId/restore',
        ...publicationHandler('draft', 'restore'),
    );

    if (resource === 'testimonials') {
        admin.post(
            '/:publicId/consent',
            requirePermission(resource, 'publish'),
            requireJson,
            async (req, res) => {
                const id = publicId(req);

                const input = parse(
                    z.object({
                        consent: z.boolean(),
                    }).strict(),
                    req.body,
                );

                await withTransaction(async connection => {
                    const row = required(await lockContent(
                        resource,
                        id,
                        connection,
                    ));

                    if (input.consent && row.status === 'published') {
                        invalid('status');
                    }

                    await recordTestimonialConsent(
                        row.id,
                        input.consent,
                        connection,
                    );

                    if (
                        !input.consent &&
                        row.status === 'published'
                    ) {
                        await updatePublication(
                            resource,
                            row,
                            'draft',
                            req.auth.actorId,
                            connection,
                        );
                    }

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
                    consent: input.consent,
                });
            },
        );
    }

    publicRouter.get(
        '/',
        async (req, res) => sendList(
            res,
            listContent(
                resource,
                parse(pageSchema, req.query),
                true,
            ),
        ),
    );

    publicRouter.get(
        '/:identifier',
        async (req, res) => {
            const identifier = parse(
                usesSlug ? slug : uuid,
                req.params.identifier,
            );

            return sendSuccess(
                res,
                await getRequiredContent(
                    resource,
                    identifier,
                    true,
                ),
            );
        },
    );

    return {
        admin,
        public: publicRouter,
    };
}
