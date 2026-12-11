import { randomUUID } from 'node:crypto';

import {
    withTransaction,
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertAdmin,
    clientScope,
    invalid,
} from '../invoices/finance.shared.js';

import {
    createRequestAuditContext,
} from '../audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../audit/audit.service.js';

import {
    decimalToMinor,
} from './online-payment.policy.js';

import {
    createRefundReference,
    assertRefundAmount,
    assertRefundDecision,
} from './online-payment-refund.policy.js';

const refundProjection = `
    r.public_id AS publicId,
    op.public_id AS paymentIntentPublicId,
    r.reference,
    r.amount,
    op.currency,
    op.provider_code AS provider,
    op.provider_environment AS mode,
    r.status,
    r.created_at AS createdAt,
    r.completed_at AS completedAt
`;

async function auditRefund({
    request,
    executor,
    publicId,
    operationCode,
    action,
}) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new Error(
            'Refund audit transaction required.',
        );
    }

    const result = await recordTrustedAuditEvent(
        createRequestAuditContext(request),
        {
            action,
            resourceType: 'payments',
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                operationCode,
                affectedCount: 1,
            },
        },
        executor,
    );

    if (result?.affectedRows !== 1) {
        throw new Error(
            'Refund audit insertion not confirmed.',
        );
    }
}

async function lockEligiblePayment(publicId, executor) {
    const identity = await queryOne(
        `
        SELECT invoice_id AS invoiceId
        FROM online_payment_intents
        WHERE public_id = ?
        `,
        [publicId],
        executor,
    );

    if (!identity) {
        throw new NotFoundError('Payment not found.');
    }

    // Acquire the invoice lock before locking the
    // payment intent and financial payment.
    const invoice = await queryOne(
        `
        SELECT
            id,
            client_id AS clientId,
            property_sale_id AS propertySaleId,
            currency,
            status
        FROM invoices
        WHERE id = ?
        FOR UPDATE
        `,
        [identity.invoiceId],
        executor,
    );

    const intent = await queryOne(
        `
        SELECT
            id,
            public_id AS publicId,
            payment_id AS paymentId,
            invoice_id AS invoiceId,
            client_id AS clientId,
            provider_code AS provider,
            method_code AS method,
            provider_environment AS mode,
            provider_reference AS providerReference,
            amount_minor AS amountMinor,
            currency,
            status,
            settled_at AS settledAt
        FROM online_payment_intents
        WHERE public_id = ?
        FOR UPDATE
        `,
        [publicId],
        executor,
    );

    if (
        !invoice ||
        !intent ||
        String(invoice.id) !== String(intent.invoiceId) ||
        invoice.propertySaleId !== null ||
        intent.status !== 'verified' ||
        !intent.settledAt ||
        invoice.currency !== 'KES' ||
        intent.currency !== 'KES'
    ) {
        invalid('payment');
    }

    const payment = await queryOne(
        `
        SELECT
            id,
            client_id AS clientId,
            amount,
            currency,
            status,
            provider_reference AS providerReference
        FROM payments
        WHERE id = ?
        FOR UPDATE
        `,
        [intent.paymentId],
        executor,
    );

    if (
        !payment ||
        !['completed', 'partially_refunded'].includes(
            payment.status,
        ) ||
        String(payment.clientId) !== String(intent.clientId) ||
        String(invoice.clientId) !== String(intent.clientId) ||
        payment.currency !== intent.currency ||
        !intent.providerReference ||
        payment.providerReference !== intent.providerReference ||
        decimalToMinor(payment.amount) !==
            Number(intent.amountMinor)
    ) {
        invalid('payment');
    }

    // Verify that this is a supported online provider.
    const supported =
        (
            intent.method === 'card' &&
            intent.provider === 'paystack'
        ) ||
        (
            intent.method === 'mpesa' &&
            intent.provider === 'mpesa'
        );

    if (
        !supported ||
        !['sandbox', 'production'].includes(intent.mode)
    ) {
        invalid('provider');
    }

    return { invoice, intent, payment };
}

async function lockRefunds(paymentId, executor) {
    return queryRows(
        `
        SELECT
            id,
            public_id AS publicId,
            reference,
            amount,
            reason,
            status,
            requested_by_admin_id AS requestedBy
        FROM payment_refunds
        WHERE payment_id = ?
        ORDER BY id
        FOR UPDATE
        `,
        [paymentId],
        executor,
    );
}

async function refundDetails(publicId, executor) {
    const result = await queryOne(
        `
        SELECT ${refundProjection}
        FROM payment_refunds r
        INNER JOIN online_payment_intents op
            ON op.payment_id = r.payment_id
        WHERE r.public_id = ?
        `,
        [publicId],
        executor,
    );

    if (!result) {
        throw new NotFoundError('Refund not found.');
    }

    return result;
}

export async function requestOnlineRefund(
    paymentPublicId,
    input,
    request,
) {
    assertAdmin(request.auth, 'payments', 'create');

    const refundReference = createRefundReference(
        paymentPublicId,
        input.idempotencyKey,
    );

    return withTransaction(async executor => {
        const { payment, intent } =
            await lockEligiblePayment(
                paymentPublicId,
                executor,
            );

        const refunds = await lockRefunds(
            payment.id,
            executor,
        );

        const existing = refunds.find(
            item => item.reference === refundReference,
        );

        if (existing) {
            if (
                decimalToMinor(existing.amount) !==
                    input.amountMinor ||
                existing.reason !== input.reason ||
                String(existing.requestedBy) !==
                    String(request.auth.actorId)
            ) {
                invalid('idempotencyKey');
            }

            return refundDetails(
                existing.publicId,
                executor,
            );
        }

        let approvedAmount;

        try {
            approvedAmount = assertRefundAmount({
                originalAmount: payment.amount,
                requestedAmountMinor: input.amountMinor,
                refunds,
            });
        } catch {
            invalid('amountMinor');
        }

        if (
            intent.method === 'mpesa' &&
            input.amountMinor % 100 !== 0
        ) {
            invalid('amountMinor');
        }

        const publicId = randomUUID();

        const result = await executeMutation(
            `
            INSERT INTO payment_refunds (
                public_id,
                payment_id,
                requested_by_admin_id,
                reference,
                amount,
                reason,
                status
            )
            VALUES (?, ?, ?, ?, ?, ?, 'requested')
            `,
            [
                publicId,
                payment.id,
                request.auth.actorId,
                refundReference,
                approvedAmount.amount,
                input.reason,
            ],
            executor,
        );

        if (result.affectedRows !== 1) {
            throw new Error(
                'Refund request persistence failed.',
            );
        }

        await auditRefund({
            request,
            executor,
            publicId,
            action: 'create',
            operationCode: 'ONLINE_REFUND_REQUESTED',
        });

        return refundDetails(
            publicId,
            executor,
        );
    });
}

export async function decideOnlineRefund(
    refundPublicId,
    decision,
    request,
) {
    assertAdmin(request.auth, 'payments', 'approve');

    return withTransaction(async executor => {
        const identity = await queryOne(
            `
            SELECT
                op.public_id AS paymentPublicId
            FROM payment_refunds r
            INNER JOIN online_payment_intents op
                ON op.payment_id = r.payment_id
            WHERE r.public_id = ?
            `,
            [refundPublicId],
            executor,
        );

        if (!identity) {
            throw new NotFoundError('Refund not found.');
        }

        const { payment } = await lockEligiblePayment(
            identity.paymentPublicId,
            executor,
        );

        const refunds = await lockRefunds(
            payment.id,
            executor,
        );

        const refund = refunds.find(
            item => item.publicId === refundPublicId,
        );

        if (!refund) {
            throw new NotFoundError('Refund not found.');
        }

        try {
            assertRefundDecision({
                requestedBy: refund.requestedBy,
                decidingAdministrator:
                    request.auth.actorId,
                currentStatus: refund.status,
                decision,
            });

            if (decision === 'approved') {
                assertRefundAmount({
                    originalAmount: payment.amount,
                    requestedAmountMinor:
                        decimalToMinor(refund.amount),
                    refunds: refunds.filter(
                        item => item.publicId !== refundPublicId,
                    ),
                });
            }
        } catch {
            invalid('decision');
        }

        const result = await executeMutation(
            `
            UPDATE payment_refunds
            SET
                status = ?,
                approved_by_admin_id = ?
            WHERE id = ?
              AND status IN ('requested', 'under_review')
            `,
            [
                decision,
                decision === 'approved'
                    ? request.auth.actorId
                    : null,
                refund.id,
            ],
            executor,
        );

        if (result.affectedRows !== 1) {
            throw new Error(
                'Refund decision was not persisted.',
            );
        }

        await auditRefund({
            request,
            executor,
            publicId: refundPublicId,
            action: 'update',
            operationCode:
                decision === 'approved'
                    ? 'ONLINE_REFUND_APPROVED'
                    : 'ONLINE_REFUND_REJECTED',
        });

        // Approval is not external execution.
        // Do not alter invoice balances, allocations,
        // receipt history or payment financial status.
        return refundDetails(
            refundPublicId,
            executor,
        );
    });
}

export async function listAdminOnlineRefunds(
    auth,
    { page, limit },
) {
    assertAdmin(auth, 'payments', 'read');

    const offset = (page - 1) * limit;

    const rows = await queryRows(
        `
        SELECT ${refundProjection}
        FROM payment_refunds r
        INNER JOIN online_payment_intents op
            ON op.payment_id = r.payment_id
        ORDER BY r.id DESC
        LIMIT ? OFFSET ?
        `,
        [limit + 1, offset],
    );

    return Object.freeze({
        items: rows.slice(0, limit),
        page,
        limit,
        hasMore: rows.length > limit,
        externalExecutionEnabled: false,
    });
}

export async function listCustomerOnlineRefunds(
    paymentPublicId,
    auth,
    { page, limit },
) {
    const clientId = clientScope(auth);
    const offset = (page - 1) * limit;

    const owner = await queryOne(
        `
        SELECT id
        FROM online_payment_intents
        WHERE public_id = ?
          AND client_id = ?
        `,
        [paymentPublicId, clientId],
    );

    if (!owner) {
        throw new NotFoundError('Payment not found.');
    }

    const rows = await queryRows(
        `
        SELECT
            r.public_id AS publicId,
            r.amount,
            op.currency,
            r.status,
            r.created_at AS createdAt,
            r.completed_at AS completedAt
        FROM payment_refunds r
        INNER JOIN online_payment_intents op
            ON op.payment_id = r.payment_id
        WHERE op.public_id = ?
          AND op.client_id = ?
        ORDER BY r.id DESC
        LIMIT ? OFFSET ?
        `,
        [
            paymentPublicId,
            clientId,
            limit + 1,
            offset,
        ],
    );

    return Object.freeze({
        items: rows.slice(0, limit),
        page,
        limit,
        hasMore: rows.length > limit,
    });
}