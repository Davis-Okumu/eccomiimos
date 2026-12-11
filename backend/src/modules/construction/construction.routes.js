import { Router } from 'express';

import {
    parse,
    publicId,
    required,
    adminGuard,
    clientGuard,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendList,
} from './construction.shared.js';

import {
    requestSchema,
    requestStatusSchema,
    requestListSchema,
} from './construction.validation.js';

import {
    listRequests,
    findRequest,
} from './construction.repository.js';

import {
    createRequest,
    updateRequestStatus,
} from './construction.service.js';

export function createPublicConstructionRouter() {
    const router = Router();

    router.post('/requests', requireJson, async (req, res) =>
        sendCreated(res, await createRequest(
            parse(requestSchema, req.body),
        ))
    );

    return router;
}

export function createClientConstructionRouter() {
    const router = Router();

    clientGuard(router);

    router.get('/requests', async (req, res) =>
        sendList(res, listRequests(
            parse(requestListSchema, req.query),
            req.auth.actorId,
        ))
    );

    router.get('/requests/:publicId', async (req, res) =>
        sendSuccess(res, required(await findRequest(
            publicId(req), req.auth.actorId,
        )))
    );

    router.post('/requests', requireJson, async (req, res) =>
        sendCreated(res, await createRequest(
            parse(requestSchema, req.body),
            req.auth,
        ))
    );

    return router;
}

export function createAdminConstructionRouter() {
    const router = Router();
    const permit = action =>
        requirePermission('construction', action);

    adminGuard(router);

    router.get('/requests', permit('read'), async (req, res) =>
        sendList(res, listRequests(
            parse(requestListSchema, req.query),
        ))
    );

    router.get('/requests/:publicId', permit('read'),
        async (req, res) =>
            sendSuccess(res, required(await findRequest(
                publicId(req),
            )))
    );

    router.patch('/requests/:publicId/status',
        permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await updateRequestStatus(
                publicId(req),
                parse(requestStatusSchema, req.body).status,
                req.auth,
            ))
    );

    return router;
}
