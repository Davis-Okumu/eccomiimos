import { Router } from 'express';

import {
    parse,
    slug,
    publicId,
    required,
    adminGuard,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendList,
} from '../construction/construction.shared.js';

import {
    categorySchema,
    serviceSchema,
    serviceListSchema,
    publishSchema,
} from './service.validation.js';

import {
    listCategories,
    listServices,
    findService,
} from './service.repository.js';

import {
    saveCategory,
    saveService,
    publishService,
    archiveService,
} from './service.service.js';

export function createPublicServicesRouter() {
    const router = Router();

    router.get('/categories', async (req, res) =>
        sendSuccess(res, await listCategories())
    );

    router.get('/', async (req, res) =>
        sendList(res, listServices(
            parse(serviceListSchema, req.query),
        ))
    );

    router.get('/:slug', async (req, res) =>
        sendSuccess(res, required(await findService(
            parse(slug, req.params.slug),
        )))
    );

    return router;
}

export function createAdminServicesRouter() {
    const router = Router();
    const permit = action =>
        requirePermission('services', action);

    adminGuard(router);

    router.get('/categories', permit('read'),
        async (req, res) =>
            sendSuccess(res, await listCategories(false))
    );

    router.post('/categories', permit('create'), requireJson,
        async (req, res) =>
            sendCreated(res, await saveCategory(
                parse(categorySchema, req.body),
                req.auth,
            ))
    );

    router.put('/categories/:publicId',
        permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await saveCategory(
                parse(categorySchema, req.body),
                req.auth,
                publicId(req),
            ))
    );

    router.get('/', permit('read'), async (req, res) =>
        sendList(res, listServices(
            parse(serviceListSchema, req.query), false,
        ))
    );

    router.get('/:publicId', permit('read'),
        async (req, res) =>
            sendSuccess(res, required(await findService(
                publicId(req), false,
            )))
    );

    router.post('/', permit('create'), requireJson,
        async (req, res) =>
            sendCreated(res, await saveService(
                parse(serviceSchema, req.body),
                req.auth,
            ))
    );

    router.put('/:publicId', permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await saveService(
                parse(serviceSchema, req.body),
                req.auth,
                publicId(req),
            ))
    );

    router.patch('/:publicId/publication',
        permit('publish'), requireJson,
        async (req, res) =>
            sendSuccess(res, await publishService(
                publicId(req),
                parse(publishSchema, req.body).published,
                req.auth,
            ))
    );

    router.patch('/:publicId/archive', permit('archive'),
        async (req, res) =>
            sendSuccess(res, await archiveService(
                publicId(req), req.auth,
            ))
    );

    return router;
}
