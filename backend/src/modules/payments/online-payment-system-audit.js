import {
    createSystemAuditContext,
} from '../audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../audit/audit.service.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function recordOnlinePaymentSystemEvent(
    event,
    executor,
) {
    if (!executor || typeof executor.execute !== 'function') {
        throw new TypeError(
            'Payment audit requires a transaction executor.',
        );
    }

    if (
        !event ||
        event.actorType !== 'system' ||
        event.operation !== 'online_payment_verified' ||
        typeof event.paymentPublicId !== 'string' ||
        !UUID_PATTERN.test(event.paymentPublicId) ||
        !['paystack', 'mpesa'].includes(event.provider)
    ) {
        throw new TypeError(
            'Unsupported financial audit event.',
        );
    }

    const result = await recordTrustedAuditEvent(
        createSystemAuditContext(),
        {
            action: 'update',
            resourceType: 'payments',
            resourceId: event.paymentPublicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                operationCode: 'ONLINE_PAYMENT_VERIFIED',
                providerCode: event.provider.toUpperCase(),
                automatic: true,
                affectedCount: 1,
            },
        },
        executor,
    );

    if (result?.affectedRows !== 1) {
        throw new Error(
            'Mandatory payment audit insertion failed.',
        );
    }

    return result;
}