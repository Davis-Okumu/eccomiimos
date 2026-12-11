import { Router } from 'express';

import {
    parse,
    uuid,
    publicId,
    adminGuard,
    clientGuard,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
} from '../construction/construction.shared.js';

import {
    milestoneSchema,
    milestoneProgressSchema,
} from './milestone.validation.js';

import {
    listMilestones,
} from './milestone.repository.js';

import {
    saveMilestone,
    updateMilestoneProgress,
} from './milestone.service.js';

export function createAdminMilestonesRouter() {
    const router = Router();
    const permit = action =>
        requirePermission('milestones', action);

    adminGuard(router);

    router.get('/project/:projectId', permit('read'),
        async (req, res) =>
            sendSuccess(res, await listMilestones(
                parse(uuid, req.params.projectId),
            ))
    );

    router.post('/', permit('create'), requireJson,
        async (req, res) =>
            sendCreated(res, await saveMilestone(
                parse(milestoneSchema, req.body),
                req.auth,
            ))
    );

    router.put('/:publicId', permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await saveMilestone(
                parse(milestoneSchema, req.body),
                req.auth,
                publicId(req),
            ))
    );

    router.patch('/:publicId/progress',
        permit('update'), requireJson,
        async (req, res) =>
            sendSuccess(res, await updateMilestoneProgress(
                publicId(req),
                parse(milestoneProgressSchema, req.body)
                    .progressPercent,
                req.auth,
            ))
    );

    return router;
}

export function createClientMilestonesRouter() {
    const router = Router();

    clientGuard(router);

    router.get('/project/:projectId', async (req, res) =>
        sendSuccess(res, await listMilestones(
            parse(uuid, req.params.projectId),
            req.auth.actorId,
        ))
    );

    return router;
}
