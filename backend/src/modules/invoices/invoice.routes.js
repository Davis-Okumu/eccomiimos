import { Router } from 'express';

import {
    requireAdministrator,
    requireClient,
} from '../../middleware/authentication.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    requireFullyAuthenticated,
} from '../auth/session.service.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../utils/response.utils.js';

import {
    parse,
    uuid,
    listSchema,
} from './finance.shared.js';

import {
    createInvoiceSchema,
    issueInvoiceSchema,
} from './invoice.validation.js';

import {
    getAdminInvoices,
    getClientInvoices,
    getInvoiceDetails,
    createInvoice,
    issueInvoice,
} from './invoice.service.js';

export function createAdminInvoicesRouter() {
    const router = Router();

    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get(
        '/',
        requirePermission('invoices', 'read'),
        async (req, res) => {
            const result = await getAdminInvoices(
                parse(listSchema, req.query),
                req.auth,
            );

            return sendPaginated(
                res,
                result.items,
                result.pagination,
            );
        },
    );

    router.get(
        '/:publicId',
        requirePermission('invoices', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getInvoiceDetails(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );

    router.post(
        '/',
        requirePermission('invoices', 'create'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await createInvoice(
                parse(createInvoiceSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/issue',
        requirePermission('invoices', 'approve'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await issueInvoice(
                parse(uuid, req.params.publicId),
                parse(issueInvoiceSchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}

export function createClientInvoicesRouter() {
    const router = Router();

    router.use(
        requireClient,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get('/', async (req, res) => {
        const result = await getClientInvoices(
            parse(listSchema, req.query),
            req.auth,
        );

        return sendPaginated(
            res,
            result.items,
            result.pagination,
        );
    });

    router.get(
        '/:publicId',
        async (req, res) => sendSuccess(
            res,
            await getInvoiceDetails(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );

    return router;
}