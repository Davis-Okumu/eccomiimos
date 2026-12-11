import { Router } from 'express';

import {
    parse,
    uuid,
    slug,
    publicId,
    adminGuard,
    clientGuard,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendList,
} from '../construction/construction.shared.js';

import {
    projectSchema,
    projectListSchema,
    projectStatusSchema,
    publicationSchema,
    progressSchema,
    gallerySchema,
} from './project.validation.js';

import {
    listProjects,
    findProject,
} from './project.repository.js';

import {
    saveProject,
    setProjectStatus,
    publishProject,
    addProgress,
    addGalleryMedia,
    removeGalleryMedia,
    archiveProject,
} from './project.service.js';

export function createPublicProjectsRouter() {
    const router = Router();

    router.get('/', async (req, res) =>
        sendList(res, listProjects(
            parse(projectListSchema, req.query),
        ))
    );

    router.get('/:slug', async (req, res) =>
        sendSuccess(res, await findProject(
            parse(slug, req.params.slug),
        ))
    );

    return router;
}

export function createClientProjectsRouter() {
    const router = Router();

    clientGuard(router);

    router.get('/', async (req, res) =>
        sendList(res, listProjects(
            parse(projectListSchema, req.query),
            {
                publicOnly: false,
                clientId: req.auth.actorId,
            },
        ))
    );

    router.get('/:publicId', async (req, res) =>
        sendSuccess(res, await findProject(
            publicId(req),
            {
                publicOnly: false,
                clientId: req.auth.actorId,
            },
        ))
    );

    return router;
}

export function createAdminProjectsRouter() {
    const router = Router();
    const permit = action =>
        requirePermission('projects', action);

    adminGuard(router);

    router.get('/', permit('read'), async (req, res) =>
        sendList(res, listProjects(
            parse(projectListSchema, req.query),
            { publicOnly: false },
        ))
    );

    router.get('/:publicId', permit('read'),
        async (req, res) =>
            sendSuccess(res, await findProject(
                publicId(req), { publicOnly: false },
            ))
    );

    router.post('/', permit('create'), requireJson,
        async (req, res) =>
            sendCreated(res, await saveProject(
                parse(projectSchema, req.body), req.auth,
            ))
    );

    router.put('/:publicId', permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await saveProject(
                parse(projectSchema, req.body),
                req.auth,
                publicId(req),
            ))
    );

    router.patch('/:publicId/status',
        permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await setProjectStatus(
                publicId(req),
                parse(projectStatusSchema, req.body).status,
                req.auth,
            ))
    );

    router.patch('/:publicId/publication',
        permit('publish'), requireJson,
        async (req, res) =>
            sendSuccess(res, await publishProject(
                publicId(req),
                parse(publicationSchema, req.body).published,
                req.auth,
            ))
    );

    router.post('/:publicId/progress',
        permit('update'), requireJson,
        async (req, res) => {
            const input = parse(progressSchema, req.body);

            return sendCreated(res, await addProgress(
                publicId(req), input, req.auth,
            ));
        }
    );

    router.post('/:publicId/gallery',
        permit('update'), requireJson,
        async (req, res) =>
            sendCreated(res, await addGalleryMedia(
                publicId(req),
                parse(gallerySchema, req.body),
                req.auth,
            ))
    );

    router.delete('/:publicId/gallery/:mediaId',
        permit('update'),
        async (req, res) =>
            sendSuccess(res, await removeGalleryMedia(
                publicId(req),
                parse(uuid, req.params.mediaId),
                req.auth,
            ))
    );

    router.patch('/:publicId/archive', permit('archive'),
        async (req, res) =>
            sendSuccess(res, await archiveProject(
                publicId(req), req.auth,
            ))
    );

    return router;
}
