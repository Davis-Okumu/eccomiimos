import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    parse,
    uuid,
} from '../invoices/finance.shared.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

import {
    isRefundExecutionReady,
    processOnlineRefund,
} from './online-payment-refund-execution.service.js';

function handler(submitRequested) {
    return async function refundExecutionHandler(
        req,
        res,
    ) {
        if (!isRefundExecutionReady()) {
            return res.status(503).json({
                code: 'REFUND_EXECUTION_UNAVAILABLE',
            });
        }

        return sendSuccess(
            res,
            await processOnlineRefund({
                publicId: parse(
                    uuid,
                    req.params.refundId,
                ),
                request: req,
                submitRequested,
            }),
        );
    };
}

export function mountRefundExecutionRoutes(router) {
    router.post(
        '/online/refunds/:refundId/execute',
        requirePermission('payments', 'approve'),
        requirePermission('payments', 'update'),
        handler(true),
    );

    router.post(
        '/online/refunds/:refundId/reconcile',
        requirePermission('payments', 'approve'),
        requirePermission('payments', 'update'),
        handler(false),
    );
}