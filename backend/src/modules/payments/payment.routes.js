import {
    mountAdminRefundRoutes,
    mountCustomerRefundRoutes,
} from './online-payment-refund.http.js';
import {
    getPaymentOperationsSummary,
} from './online-payment-admin-summary.js';
import { Router } from 'express';

import {
    getCustomerOnlinePaymentMethods,
    getAdministratorOnlinePaymentReadiness,
    initiateCustomerOnlinePayment,
    getCustomerOnlinePaymentStatus,
} from './online-payment.http.js';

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
} from '../invoices/finance.shared.js';

import {
    manualMethodSchema,
    recordPaymentSchema,
    paymentMethodStatusSchema,
} from './payment.validation.js';

import {
    getPayments,
    getPaymentDetails,
    getPaymentReceipt,
    getPaymentMethods,
    changePaymentMethodStatus,
    recordPayment,
} from './payment.service.js';

function addReadRoutes(router, administrator) {
    const guards = administrator
        ? [requirePermission('payments', 'read')]
        : [];

    router.get(
        '/',
        ...guards,
        async (req, res) => {
            const result = await getPayments(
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
        '/:publicId/receipt',
        ...guards,
        async (req, res) => sendSuccess(
            res,
            await getPaymentReceipt(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );

    router.get(
        '/:publicId',
        ...guards,
        async (req, res) => sendSuccess(
            res,
            await getPaymentDetails(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );
}

export function createAdminPaymentsRouter() {
    const router = Router();

    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get(
        '/methods',
        requirePermission('payments', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getPaymentMethods(req.auth),
        ),
    );

    router.patch(
        '/methods/:code/status',
        requirePermission('payments', 'update'),
        requireJson,
        async (req, res) => {
            const code = parse(
                manualMethodSchema,
                req.params.code,
            );

            const input = parse(
                paymentMethodStatusSchema,
                req.body,
            );

            return sendSuccess(
                res,
                await changePaymentMethodStatus(
                    code,
                    input.active,
                    req.auth,
                ),
            );
        },
    );

    router.post(
        '/',
        requirePermission('payments', 'create'),
        requirePermission('payments', 'approve'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await recordPayment(
                parse(recordPaymentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get(
        '/online/readiness',
        requirePermission('payments', 'read'),
        getAdministratorOnlinePaymentReadiness,
    );

    router.get(
        '/online/operations',
        requirePermission('payments', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getPaymentOperationsSummary(req.auth),
        ),
    );

    mountAdminRefundRoutes(router);

    addReadRoutes(router, true);

    return router;
}

export function createClientPaymentsRouter() {
    const router = Router();

    router.use(
        requireClient,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get(
        '/online/methods',
        getCustomerOnlinePaymentMethods,
    );

    router.post(
        '/online/initiate',
        requireJson,
        initiateCustomerOnlinePayment,
    );

    router.get(
        '/online/:publicId/status',
        getCustomerOnlinePaymentStatus,
    );

    mountCustomerRefundRoutes(router);

    addReadRoutes(router, false);

    return router;
}