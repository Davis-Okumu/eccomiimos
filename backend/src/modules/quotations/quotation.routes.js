import { Router } from 'express';

import {
    parse,
    publicId,
    adminGuard,
    clientGuard,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendList,
} from '../enquiries/crm.shared.js';

import {
    createQuotationSchema,
    quotationListSchema,
    quotationStatusInputSchema,
    quotationResponseSchema,
} from './quotation.validation.js';

import {
    listQuotations,
} from './quotation.repository.js';

import {
    createQuotation,
    getQuotation,
    updateQuotationStatus,
    respondToQuotation,
} from './quotation.service.js';

export function createAdminQuotationsRouter() {
    const router = Router();

    adminGuard(router);

    router.get(
        '/',
        requirePermission('quotations', 'read'),
        async (req, res) => sendList(
            res,
            listQuotations(
                parse(quotationListSchema, req.query),
            ),
        ),
    );

    router.post(
        '/',
        requirePermission('quotations', 'create'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await createQuotation(
                parse(createQuotationSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get(
        '/:publicId',
        requirePermission('quotations', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getQuotation(
                publicId(req),
                req.auth,
            ),
        ),
    );

    router.patch(
        '/:publicId/status',
        requirePermission('quotations', 'approve'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await updateQuotationStatus(
                publicId(req),
                parse(quotationStatusInputSchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}

export function createClientQuotationsRouter() {
    const router = Router();

    clientGuard(router);

    router.get('/', async (req, res) =>
        sendList(
            res,
            listQuotations(
                parse(quotationListSchema, req.query),
                req.auth.actorId,
            ),
        )
    );

    router.get('/:publicId', async (req, res) =>
        sendSuccess(
            res,
            await getQuotation(
                publicId(req),
                req.auth,
            ),
        )
    );

    router.post(
        '/:publicId/respond',
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await respondToQuotation(
                publicId(req),
                parse(quotationResponseSchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}