import { Router } from 'express';

import {
    parse,
    publicId,
    adminGuard,
    clientGuard,
    requirePermission,
    requireJson,
    sendCreated,
    sendSuccess,
    sendList,
} from './crm.shared.js';

import {
    createEnquirySchema,
    enquiryListSchema,
    enquiryStatusInputSchema,
    enquiryAssignmentSchema,
    adminMessageSchema,
    clientMessageSchema,
} from './enquiry.validation.js';

import {
    listEnquiries,
} from './enquiry.repository.js';

import {
    createEnquiry,
    getEnquiry,
    updateEnquiryStatus,
    assignEnquiry,
    addEnquiryMessage,
} from './enquiry.service.js';

export function createPublicEnquiriesRouter() {
    const router = Router();

    router.post(
        '/',
        requireJson,
        async (req, res) => sendCreated(
            res,
            await createEnquiry(
                parse(createEnquirySchema, req.body),
            ),
        ),
    );

    return router;
}

export function createClientEnquiriesRouter() {
    const router = Router();

    clientGuard(router);

    router.get('/', async (req, res) =>
        sendList(
            res,
            listEnquiries(
                parse(enquiryListSchema, req.query),
                req.auth.actorId,
            ),
        ),
    );

    router.post('/', requireJson, async (req, res) =>
        sendCreated(
            res,
            await createEnquiry(
                parse(createEnquirySchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get('/:publicId', async (req, res) =>
        sendSuccess(
            res,
            await getEnquiry(publicId(req), req.auth),
        ),
    );

    router.post(
        '/:publicId/messages',
        requireJson,
        async (req, res) => sendCreated(
            res,
            await addEnquiryMessage(
                publicId(req),
                parse(clientMessageSchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}

export function createAdminEnquiriesRouter() {
    const router = Router();

    adminGuard(router);

    router.get(
        '/',
        requirePermission('enquiries', 'read'),
        async (req, res) => sendList(
            res,
            listEnquiries(
                parse(enquiryListSchema, req.query),
            ),
        ),
    );

    router.get(
        '/:publicId',
        requirePermission('enquiries', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getEnquiry(publicId(req), req.auth),
        ),
    );

    router.patch(
        '/:publicId/status',
        requirePermission('enquiries', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await updateEnquiryStatus(
                publicId(req),
                parse(enquiryStatusInputSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.patch(
        '/:publicId/assignment',
        requirePermission('enquiries', 'assign'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await assignEnquiry(
                publicId(req),
                parse(enquiryAssignmentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/messages',
        requirePermission('enquiries', 'update'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await addEnquiryMessage(
                publicId(req),
                parse(adminMessageSchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}