import { Router } from 'express';

import {
    parse,
    publicId,
    adminGuard,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendList,
} from '../enquiries/crm.shared.js';

import {
    createLeadSchema,
    leadListSchema,
    leadStatusInputSchema,
    leadAssignmentSchema,
    leadActivitySchema,
} from './lead.validation.js';

import {
    listLeads,
} from './lead.repository.js';

import {
    createLead,
    getLead,
    updateLeadStatus,
    assignLead,
    addLeadActivity,
} from './lead.service.js';

export function createAdminLeadsRouter() {
    const router = Router();

    adminGuard(router);

    router.get(
        '/',
        requirePermission('leads', 'read'),
        async (req, res) => sendList(
            res,
            listLeads(
                parse(leadListSchema, req.query),
            ),
        ),
    );

    router.post(
        '/',
        requirePermission('leads', 'create'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await createLead(
                parse(createLeadSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get(
        '/:publicId',
        requirePermission('leads', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getLead(publicId(req)),
        ),
    );

    router.patch(
        '/:publicId/status',
        requirePermission('leads', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await updateLeadStatus(
                publicId(req),
                parse(leadStatusInputSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.patch(
        '/:publicId/assignment',
        requirePermission('leads', 'assign'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await assignLead(
                publicId(req),
                parse(leadAssignmentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/activities',
        requirePermission('leads', 'update'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await addLeadActivity(
                publicId(req),
                parse(leadActivitySchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}