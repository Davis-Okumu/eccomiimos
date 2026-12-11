import {
    mountRefundExecutionRoutes,
} from './online-payment-refund-execution.http.js';
import { z } from 'zod';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    sendSuccess,
    sendCreated,
} from '../../utils/response.utils.js';

import {
    parse,
    uuid,
    listSchema,
} from '../invoices/finance.shared.js';

import {
    requestOnlineRefund,
    decideOnlineRefund,
    listAdminOnlineRefunds,
    listCustomerOnlineRefunds,
} from './online-payment-refund.service.js';

const requestSchema = z.object({
    amountMinor: z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    reason: z.string()
        .trim()
        .min(5)
        .max(500),

    idempotencyKey: z.string()
        .regex(/^[A-Za-z0-9_-]{16,100}$/),
}).strict();

const decisionSchema = z.object({
    decision: z.enum([
        'approved',
        'rejected',
    ]),
}).strict();

export function mountAdminRefundRoutes(router) {
    mountRefundExecutionRoutes(router);
    router.get(
        '/online/refunds',
        requirePermission('payments', 'read'),
        async (req, res) => sendSuccess(
            res,
            await listAdminOnlineRefunds(
                req.auth,
                parse(listSchema, req.query),
            ),
        ),
    );

    router.post(
        '/online/:publicId/refunds',
        requirePermission('payments', 'create'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await requestOnlineRefund(
                parse(uuid, req.params.publicId),
                parse(requestSchema, req.body),
                req,
            ),
        ),
    );

    router.patch(
        '/online/refunds/:refundId/decision',
        requirePermission('payments', 'approve'),
        requireJson,
        async (req, res) => {
            const input = parse(
                decisionSchema,
                req.body,
            );

            return sendSuccess(
                res,
                await decideOnlineRefund(
                    parse(uuid, req.params.refundId),
                    input.decision,
                    req,
                ),
            );
        },
    );
}

export function mountCustomerRefundRoutes(router) {
    router.get(
        '/online/:publicId/refunds',
        async (req, res) => sendSuccess(
            res,
            await listCustomerOnlineRefunds(
                parse(uuid, req.params.publicId),
                req.auth,
                parse(listSchema, req.query),
            ),
        ),
    );
}