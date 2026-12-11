import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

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
    invalid,
} from '../invoices/finance.shared.js';

import {
    updateInvoiceBalance,
    insertInvoiceHistory,
} from '../invoices/invoice.repository.js';

import {
    createRequestAuditContext,
    createSystemAuditContext,
} from '../audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../audit/audit.service.js';

import {
    getPaymentApplication,
} from './online-payment.composition.js';

import {
    createOnlinePaymentConfig,
} from './online-payment.config.js';

import {
    REFUND_EXECUTION_ENABLED,
} from './online-payment-refund.policy.js';

import {
    decimalToMinor,
} from './online-payment.policy.js';

import {
    calculateRefundAccounting,
} from './online-payment-refund-accounting.policy.js';

import {
    createSandboxPaystackRefundProvider,
} from './providers/paystack-refund.provider.js';

export function isRefundExecutionReady() {
    if (REFUND_EXECUTION_ENABLED !== true) {
        return false;
    }

    const application = getPaymentApplication();

    return (
        application.ready === true &&
        application.runtime.registry?.mode === 'sandbox' &&
        application.runtime.registry?.has('card')
    );
}

function requireExecutionReady() {
    if (!isRefundExecutionReady()) {
        throw new Error('Refund execution unavailable.');
    }
}

function assertOne(result, message) {
    if (result?.affectedRows !== 1) {
        throw new Error(message);
    }
}

async function audit({
    context,
    publicId,
    operationCode,
    executor,
}) {
    const result = await recordTrustedAuditEvent(
        context,
        {
            action: 'update',
            resourceType: 'payments',
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                operationCode,
                providerCode: 'PAYSTACK',
                affectedCount: 1,
            },
        },
        executor,
    );

    assertOne(
        result,
        'Mandatory refund audit failed.',
    );
}

async function lockContext(publicId, executor) {
    const identity = await queryOne(
        `
        SELECT
            r.payment_id AS paymentId,
            op.invoice_id AS invoiceId
        FROM payment_refunds r
        INNER JOIN online_payment_intents op
            ON op.payment_id = r.payment_id
        WHERE r.public_id = ?
        `,
        [publicId],
        executor,
    );

    if (!identity) {
        throw new NotFoundError('Refund not found.');
    }

    // Consistent lock order:
    // invoice -> intent -> payment -> refunds -> allocations.
    const invoice = await queryOne(
        `
        SELECT
            id,
            client_id AS clientId,
            property_sale_id AS propertySaleId,
            contract_id AS contractId,
            project_id AS projectId,
            quotation_id AS quotationId,
            currency,
            status,
            total_amount AS totalAmount,
            paid_amount AS paidAmount,
            (
                due_date IS NOT NULL
                AND due_date < UTC_DATE()
            ) AS isOverdue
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
            payment_id AS paymentId,
            invoice_id AS invoiceId,
            client_id AS clientId,
            method_code AS method,
            provider_code AS provider,
            provider_environment AS mode,
            provider_reference AS providerReference,
            amount_minor AS amountMinor,
            currency,
            status,
            settled_at AS settledAt
        FROM online_payment_intents
        WHERE payment_id = ?
        FOR UPDATE
        `,
        [identity.paymentId],
        executor,
    );

    const payment = await queryOne(
        `
        SELECT
            id,
            amount,
            status,
            currency,
            client_id AS clientId,
            provider_reference AS providerReference
        FROM payments
        WHERE id = ?
        FOR UPDATE
        `,
        [identity.paymentId],
        executor,
    );

    const refunds = await queryRows(
        `
        SELECT
            id,
            public_id AS publicId,
            reference,
            amount,
            status,
            requested_by_admin_id AS requestedBy,
            approved_by_admin_id AS approvedBy,
            provider_reference AS providerRefundId
        FROM payment_refunds
        WHERE payment_id = ?
        ORDER BY id
        FOR UPDATE
        `,
        [identity.paymentId],
        executor,
    );

    const refund = refunds.find(
        row => row.publicId === publicId,
    );

    if (!invoice || !intent || !payment || !refund) {
        invalid('refund');
    }

    if (
        invoice.propertySaleId !== null ||
        invoice.contractId !== null ||
        invoice.projectId !== null ||
        invoice.quotationId !== null ||
        intent.method !== 'card' ||
        intent.provider !== 'paystack' ||
        intent.mode !== 'sandbox' ||
        intent.status !== 'verified' ||
        !intent.settledAt ||
        !intent.providerReference ||
        payment.providerReference !== intent.providerReference ||
        String(intent.invoiceId) !== String(invoice.id) ||
        String(intent.paymentId) !== String(payment.id) ||
        String(intent.clientId) !== String(invoice.clientId) ||
        String(intent.clientId) !== String(payment.clientId) ||
        intent.currency !== 'KES' ||
        invoice.currency !== 'KES' ||
        payment.currency !== 'KES' ||
        Number(intent.amountMinor) !==
            decimalToMinor(payment.amount) ||
        !refund.requestedBy ||
        !refund.approvedBy ||
        String(refund.requestedBy) ===
            String(refund.approvedBy)
    ) {
        invalid('refund');
    }

    return {
        invoice,
        intent,
        payment,
        refunds,
        refund,
    };
}

function summarize(refund, status = refund.status) {
    return Object.freeze({
        publicId: refund.publicId,
        amount: refund.amount,
        currency: 'KES',
        status,
        provider: 'paystack',
        mode: 'sandbox',
    });
}

async function lockAccounting(context, executor) {
    const {
        invoice,
        payment,
        refunds,
        refund,
    } = context;

    if (![
        'completed',
        'partially_refunded',
    ].includes(payment.status)) {
        invalid('payment');
    }

    // Installment and commercial reversals require their
    // dedicated financial workflows.
    const installment = await queryOne(
        `
        SELECT id
        FROM invoice_installments
        WHERE invoice_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [invoice.id],
        executor,
    );

    if (installment) {
        invalid('invoice');
    }

    const rows = await queryRows(
        `
        SELECT
            id,
            invoice_id AS invoiceId,
            invoice_installment_id AS invoiceInstallmentId,
            sale_installment_id AS saleInstallmentId,
            allocated_amount AS amount
        FROM payment_allocations
        WHERE payment_id = ?
          AND reversed_at IS NULL
        ORDER BY id
        FOR UPDATE
        `,
        [payment.id],
        executor,
    );

    if (
        rows.length !== 1 ||
        String(rows[0].invoiceId) !== String(invoice.id) ||
        rows[0].invoiceInstallmentId !== null ||
        rows[0].saleInstallmentId !== null
    ) {
        invalid('allocation');
    }

    const allocation = rows[0];

    const completedRefundAmounts = refunds
        .filter(row => row.status === 'completed')
        .map(row => row.amount);

    const accounting = calculateRefundAccounting({
        paymentAmount: payment.amount,
        invoiceTotal: invoice.totalAmount,
        invoicePaid: invoice.paidAmount,
        activeAllocationAmount: allocation.amount,
        completedRefundAmounts,
        refundAmount: refund.amount,
        invoiceStatus: invoice.status,
    });

    return {
        allocation,
        accounting,
    };
}

async function prepareRefund(
    publicId,
    request,
    submitRequested,
) {
    return withTransaction(async executor => {
        const context = await lockContext(
            publicId,
            executor,
        );

        const {
            refund,
            intent,
            payment,
        } = context;

        if (refund.status === 'completed') {
            return {
                finished: true,
                result: summarize(refund),
            };
        }

        if (![
            'approved',
            'processing',
        ].includes(refund.status)) {
            invalid('refund');
        }

        await lockAccounting(
            context,
            executor,
        );

        let submit = false;

        if (refund.status === 'approved') {
            if (!submitRequested) {
                return {
                    finished: true,
                    result: summarize(refund),
                };
            }

            const result = await executeMutation(
                `
                UPDATE payment_refunds
                SET status = 'processing'
                WHERE id = ?
                  AND status = 'approved'
                `,
                [refund.id],
                executor,
            );

            assertOne(
                result,
                'Refund execution claim failed.',
            );

            await audit({
                context:
                    createRequestAuditContext(request),
                publicId,
                operationCode:
                    'ONLINE_REFUND_EXECUTION_CLAIMED',
                executor,
            });

            submit = true;
        }

        return Object.freeze({
            finished: false,
            submit,
            expected: Object.freeze({
                refundReference: refund.reference,
                transactionReference:
                    intent.providerReference,
                originalAmountMinor:
                    decimalToMinor(payment.amount),
                amountMinor:
                    decimalToMinor(refund.amount),
            }),
        });
    });
}

async function completeRefund(publicId, evidence) {
    if (
        !evidence ||
        evidence.provider !== 'paystack' ||
        evidence.mode !== 'sandbox' ||
        evidence.status !== 'processed'
    ) {
        throw new Error(
            'Completed provider evidence required.',
        );
    }

    return withTransaction(async executor => {
        const context = await lockContext(
            publicId,
            executor,
        );

        const {
            refund,
            invoice,
            intent,
            payment,
        } = context;

        if (refund.status === 'completed') {
            if (
                refund.providerRefundId !==
                    evidence.providerRefundId
            ) {
                throw new Error(
                    'Completed refund identity conflict.',
                );
            }

            return summarize(refund);
        }

        if (
            refund.status !== 'processing' ||
            evidence.refundReference !== refund.reference ||
            evidence.transactionReference !==
                intent.providerReference ||
            evidence.amountMinor !==
                decimalToMinor(refund.amount) ||
            evidence.currency !== 'KES' ||
            (
                refund.providerRefundId !== null &&
                refund.providerRefundId !==
                    evidence.providerRefundId
            )
        ) {
            throw new Error(
                'Refund settlement evidence mismatch.',
            );
        }

        // The invoice and payment remain locked while the
        // provider refund is applied to internal accounting.
        const {
            allocation,
            accounting,
        } = await lockAccounting(
            context,
            executor,
        );

        const reversal = await executeMutation(
            `
            UPDATE payment_allocations
            SET reversed_at = UTC_TIMESTAMP(6)
            WHERE id = ?
              AND reversed_at IS NULL
            `,
            [allocation.id],
            executor,
        );

        assertOne(
            reversal,
            'Allocation reversal not confirmed.',
        );

        // Preserve the original allocation and create a
        // replacement for the unrefunded balance.
        if (accounting.hasRemainingAllocation) {
            assertOne(
                await executeMutation(
                    `
                    INSERT INTO payment_allocations (
                        public_id,
                        payment_id,
                        invoice_id,
                        allocated_amount,
                        allocated_by_admin_id
                    )
                    VALUES (?, ?, ?, ?, NULL)
                    `,
                    [
                        randomUUID(),
                        payment.id,
                        invoice.id,
                        accounting.remainingAllocation,
                    ],
                    executor,
                ),
                'Replacement allocation not confirmed.',
            );
        }

        const invoiceStatus =
            accounting.invoiceStatus === 'issued' &&
            Number(invoice.isOverdue) === 1
                ? 'overdue'
                : accounting.invoiceStatus;

        assertOne(
            await updateInvoiceBalance({
                invoiceId: invoice.id,
                paidAmount: accounting.paidAmount,
                status: invoiceStatus,
            }, executor),
            'Invoice balance reversal not confirmed.',
        );

        if (invoice.status !== invoiceStatus) {
            await insertInvoiceHistory({
                invoiceId: invoice.id,
                administratorId: null,
                previousStatus: invoice.status,
                newStatus: invoiceStatus,
                reason: 'Provider-confirmed payment refund.',
            }, executor);
        }

        assertOne(
            await executeMutation(
                `
                UPDATE payments
                SET
                    status = ?,
                    row_version = row_version + 1
                WHERE id = ?
                  AND status IN (
                    'completed',
                    'partially_refunded'
                  )
                `,
                [
                    accounting.paymentStatus,
                    payment.id,
                ],
                executor,
            ),
            'Payment refund status not confirmed.',
        );

        assertOne(
            await executeMutation(
                `
                UPDATE payment_refunds
                SET
                    status = 'completed',
                    provider_reference = ?,
                    completed_at = UTC_TIMESTAMP(6)
                WHERE id = ?
                  AND status = 'processing'
                `,
                [
                    evidence.providerRefundId,
                    refund.id,
                ],
                executor,
            ),
            'Refund completion not confirmed.',
        );

        // Original receipts are immutable historical records.
        // Refund status is maintained separately.

        await audit({
            context: createSystemAuditContext(),
            publicId,
            operationCode:
                'ONLINE_REFUND_ACCOUNTING_COMPLETED',
            executor,
        });

        // Existing refund accounting and transactional audit
        // must complete before an in-app test notification.
        await publishBusinessNotification({
            eventName:
                BUSINESS_NOTIFICATION_EVENTS.SANDBOX_REFUND_COMPLETED,

            clientId: payment.clientId,
            subjectPublicId: refund.publicId,
            occurrence: 'completed',
        }, executor);

        return summarize(refund, 'completed');
    });
}

export async function processOnlineRefund({
    publicId,
    request,
    submitRequested = false,
}) {
    assertAdmin(request.auth, 'payments', 'approve');
    assertAdmin(request.auth, 'payments', 'update');

    // Must fail before database access or provider requests
    // when the financial execution lock remains closed.
    requireExecutionReady();

    const config = createOnlinePaymentConfig(
        process.env,
    );

    if (
        config.mode !== 'sandbox' ||
        config.card.enabled !== true
    ) {
        throw new Error(
            'Sandbox refund configuration required.',
        );
    }

    const provider = createSandboxPaystackRefundProvider({
        secretKey: config.card.secretKey,
        timeoutMs: config.timeoutMs,
    });

    const prepared = await prepareRefund(
        publicId,
        request,
        submitRequested,
    );

    if (prepared.finished) {
        return prepared.result;
    }

    if (prepared.submit) {
        try {
            await provider.submit(prepared.expected);
        } catch {
            // Never repeat a possibly accepted POST.
            // The durable processing state is retained.
        }
    }

    let evidence;

    try {
        evidence = await provider.verify(
            prepared.expected,
        );
    } catch {
        return Object.freeze({
            publicId,
            status: 'processing',
            reviewRequired: true,
            reason: 'REFUND_VERIFICATION_UNCONFIRMED',
        });
    }

    if (!evidence) {
        return Object.freeze({
            publicId,
            status: 'processing',
            reviewRequired: true,
            reason: 'PROVIDER_REFUND_NOT_FOUND',
        });
    }

    if (evidence.status !== 'processed') {
        return Object.freeze({
            publicId,
            status: 'processing',
            providerStatus: evidence.status,
            reviewRequired: [
                'failed',
                'needs-attention',
            ].includes(evidence.status),
        });
    }

    return completeRefund(publicId, evidence);
}