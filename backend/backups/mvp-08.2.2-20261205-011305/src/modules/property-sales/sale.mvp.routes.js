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
    sendSuccess,
    sendPaginated,
} from '../../utils/response.utils.js';

import {
    parse,
    uuid,
    listSchema,
} from '../invoices/finance.shared.js';

import {
    getSales,
    getSale,
    getReservations,
} from './sale.mvp.service.js';

function createRouter(administrator) {
    const router = Router();

    router.use(
        administrator
            ? requireAdministrator
            : requireClient,
        requireFullyAuthenticated,
        requireCsrf,
    );

    if (administrator) {
        router.use(
            requirePermission('property_sales', 'read'),
        );
    }

    router.get('/', async (req, res) => {
        const result = await getSales(
            parse(listSchema, req.query),
            req.auth,
        );

        return sendPaginated(
            res,
            result.items,
            result.pagination,
        );
    });

    router.get('/reservations', async (req, res) => {
        const result = await getReservations(
            parse(listSchema, req.query),
            req.auth,
        );

        return sendPaginated(
            res,
            result.items,
            result.pagination,
        );
    });

    router.get('/:publicId', async (req, res) => {
        return sendSuccess(
            res,
            await getSale(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        );
    });

    return router;
}

export function createAdminSalesRouter() {
    return createRouter(true);
}

export function createClientSalesRouter() {
    return createRouter(false);
}