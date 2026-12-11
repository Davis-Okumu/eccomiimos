import {
    recordOnlinePaymentSystemEvent,
} from './online-payment-system-audit.js';
import {
    queryOne,
} from '../../database/index.js';

import {
    createOnlinePaymentRuntime,
} from './online-payment.runtime.js';

import {
    createOnlinePaymentReconciliation,
} from './online-payment-reconciliation.service.js';

/**
 * Resolve the authenticated internal customer identity.
 *
 * The identifier originates from the authenticated
 * session, never from the payment request body.
 */
export function createPaymentCustomerResolver({
    query = queryOne,
} = {}) {
    if (typeof query !== 'function') {
        throw new TypeError(
            'Customer query dependency required.',
        );
    }

    return async function resolvePaymentCustomer(
        clientId,
    ) {
        if (
            !/^[1-9]\d{0,19}$/.test(
                String(clientId ?? ''),
            )
        ) {
            return null;
        }

        const client = await query(
            `SELECT
                id,
                email,
                phone
             FROM clients
             WHERE id = ?
               AND status = 'active'
               AND archived_at IS NULL
             LIMIT 1`,
            [clientId],
        );

        if (
            !client ||
            String(client.id) !== String(clientId) ||
            typeof client.email !== 'string' ||
            !client.email.trim()
        ) {
            return null;
        }

        return Object.freeze({
            id: client.id,
            email: client.email,
            ...(typeof client.phone === 'string' && client.phone.trim()
                ? { phone: client.phone }
                : {}),
        });
    };
}

/**
 * Mandatory financial audit boundary.
 *
 * Audit failures must propagate to the settlement
 * transaction. No best-effort audit insertion.
 *
 * The canonical system actor adapter is supplied
 * by application composition after acceptance tests.
 */
export function createPaymentAuditBoundary({
    recordSystemEvent,
}) {
    if (typeof recordSystemEvent !== 'function') {
        throw new TypeError(
            'System audit dependency required.',
        );
    }

    return async function writePaymentAudit(
        event,
        executor,
    ) {
        if (
            !executor ||
            typeof executor.execute !== 'function'
        ) {
            throw new Error(
                'Financial audit requires a transaction.',
            );
        }

        if (
            !event ||
            typeof event !== 'object' ||
            Array.isArray(event)
        ) {
            throw new TypeError(
                'Invalid financial audit event.',
            );
        }

        const result = await recordSystemEvent(
            event,
            executor,
        );

        if (
            !result ||
            result.affectedRows !== 1
        ) {
            throw new Error(
                'Financial audit insertion not confirmed.',
            );
        }

        return result;
    };
}

/**
 * Compose payment dependencies without activating
 * external financial operations.
 */
export function createPaymentApplication({
    env = process.env,
    providerOptions = {},
    query = queryOne,
    recordSystemEvent,
} = {}) {
    const resolveClient =
        createPaymentCustomerResolver({
            query,
        });

    const writeAudit =
        typeof recordSystemEvent === 'function'
            ? createPaymentAuditBoundary({
                recordSystemEvent,
            })
            : undefined;

    const runtime = createOnlinePaymentRuntime({
        env,
        providerOptions,
        writeAudit,
    });

    const reconciliation =
        createOnlinePaymentReconciliation({
            enabled: runtime.ready === true,
            repository: runtime.repository,
            service: runtime.service,
        });

    return Object.freeze({
        runtime,
        resolveClient,
        reconciliation,
        ready: runtime.ready === true,
    });
}

let application = null;

export function getPaymentApplication() {
    if (!application) {
        application = createPaymentApplication({
            recordSystemEvent: recordOnlinePaymentSystemEvent,
        });
    }

    return application;
}
