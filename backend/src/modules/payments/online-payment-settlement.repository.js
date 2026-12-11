import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    getOnlinePaymentNotificationEvent,
} from '../notifications/business-notification.policy.js';

import {
    resolveStoredPaymentProvider,
    resolveStoredProviderReference,
} from './online-payment-recovery.policy.js';

import {
    randomUUID,
} from 'node:crypto';

import {
    withTransaction,
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    lockInvoice,
    updateInvoiceBalance,
    insertInvoiceHistory,
} from '../invoices/invoice.repository.js';

import {
    reference,
} from '../invoices/finance.shared.js';

import {
    findOnlinePaymentIntent,
} from './online-payment-intent.repository.js';

import {
    calculateOnlineSettlement,
} from './online-payment-settlement.policy.js';

import {
    verifyCardEvidence,
    verifyPaystackMpesaEvidence,
} from './online-payment.verification.js';

async function lockFinancialPayment(
    paymentId,
    executor,
) {
    return queryOne(
        `SELECT
            p.id,
            p.public_id AS publicId,
            p.client_id AS clientId,
            p.reference,
            p.provider_reference AS providerReference,
            p.amount,
            p.currency,
            p.status,
            pm.code AS methodCode,
            pm.name AS methodName
         FROM payments p
         INNER JOIN payment_methods pm
             ON pm.id = p.payment_method_id
         WHERE p.id = ?
         FOR UPDATE`,
        [paymentId],
        executor,
    );
}

async function assertNoExistingAllocation(
    paymentId,
    executor,
) {
    const allocation = await queryOne(
        `SELECT id
         FROM payment_allocations
         WHERE payment_id = ?
         LIMIT 1
         FOR UPDATE`,
        [paymentId],
        executor,
    );

    if (allocation) {
        throw new Error('Payment allocation already exists.');
    }
}

async function assertNoExistingReceipt(
    paymentId,
    executor,
) {
    const receipt = await queryOne(
        `SELECT id
         FROM payment_receipts
         WHERE payment_id = ?
         LIMIT 1
         FOR UPDATE`,
        [paymentId],
        executor,
    );

    if (receipt) {
        throw new Error('Payment receipt already exists.');
    }
}

async function insertOnlineAllocation({
    paymentId,
    invoiceId,
    amount,
}, executor) {
    await executeMutation(
        `INSERT INTO payment_allocations (
            public_id,
            payment_id,
            invoice_id,
            allocated_amount,
            allocated_by_admin_id
         ) VALUES (?, ?, ?, ?, NULL)`,
        [
            randomUUID(),
            paymentId,
            invoiceId,
            amount,
        ],
        executor,
    );
}

async function insertOnlineReceipt({
    payment,
    invoice,
    intent,
    settlement,
}, executor) {
    const receiptPublicId = randomUUID();
    const receiptNumber = reference('RCT');

    const snapshot = {
        receiptNumber,
        paymentPublicId: payment.publicId,
        paymentReference: payment.reference,
        invoicePublicId: invoice.publicId,
        method: payment.methodName,
        provider: intent.provider,
        amount: settlement.amount,
        currency: settlement.currency,
        outstandingAmount: settlement.outstandingAmount,
        recordingType: 'online',
    };

    await executeMutation(
        `INSERT INTO payment_receipts (
            public_id,
            payment_id,
            receipt_number,
            issued_at,
            receipt_snapshot
         ) VALUES (?, ?, ?, UTC_TIMESTAMP(6), ?)`,
        [
            receiptPublicId,
            payment.id,
            receiptNumber,
            JSON.stringify(snapshot),
        ],
        executor,
    );

    return {
        publicId: receiptPublicId,
        receiptNumber,
    };
}

export function createOnlineSettlementRepository({
    registry,
    writeAudit,
}) {
    if (
        !registry ||
        typeof registry.get !== 'function' ||
        typeof writeAudit !== 'function'
    ) {
        throw new Error('Settlement dependencies missing.');
    }

    async function settleVerifiedPayment({
        paymentPublicId,
    }) {
        // Read the immutable payment association.
        // No provider network request is made while
        // holding database transaction locks.

        const initial = await withTransaction(
            async connection => {
                const intent =
                    await findOnlinePaymentIntent(
                        paymentPublicId,
                        connection,
                    );

                if (!intent) {
                    throw new Error('Payment intent not found.');
                }

                return intent;
            },
        );

        if (initial.status === 'verified') {
            return initial;
        }

        if (
            !['card', 'mpesa'].includes(initial.method) ||
            initial.provider !== 'paystack'
        ) {
            throw new Error(
                'Provider settlement is not authorized.',
            );
        }

        if (initial.mode !== registry.mode) {
            throw new Error('Provider environment mismatch.');
        }

        const provider = resolveStoredPaymentProvider(
            registry,
            initial,
        );

        const providerReference =
            resolveStoredProviderReference(initial);

        if (!providerReference) {
            throw new Error('Provider reference unavailable.');
        }

        // Independently retrieve provider evidence.
        // Never trust evidence supplied by a route,
        // webhook payload or customer request.

        const evidence = await provider.verify(
            providerReference,
        );

        const verifyEvidence =
            initial.method === 'mpesa'
                ? verifyPaystackMpesaEvidence
                : verifyCardEvidence;

        const verified = verifyEvidence(
            {
                ...initial,
                providerReference,
            },
            evidence,
        );

        if (!verified.verified) {
            throw new Error(
                'Provider settlement verification failed.',
            );
        }

        return withTransaction(async connection => {
            // Lock the invoice before locking the intent.
            // Other invoice payment operations must use
            // the same lock ordering.

            const invoiceIdentity = await queryOne(
                `SELECT public_id AS publicId
                 FROM invoices
                 WHERE id = ?`,
                [initial.invoiceId],
                connection,
            );

            if (!invoiceIdentity) {
                throw new Error('Invoice not found.');
            }

            const invoice = await lockInvoice(
                invoiceIdentity.publicId,
                connection,
            );

            if (!invoice) {
                throw new Error('Invoice not found.');
            }

            const intent = await findOnlinePaymentIntent(
                paymentPublicId,
                connection,
                { lock: true },
            );

            if (!intent) {
                throw new Error('Payment intent not found.');
            }

            if (intent.status === 'verified') {
                return intent;
            }

            if (
                String(intent.invoiceId) !==
                    String(initial.invoiceId) ||
                String(intent.paymentId) !==
                    String(initial.paymentId) ||
                intent.requestHash !== initial.requestHash ||
                intent.mode !== initial.mode ||
                intent.method !== initial.method ||
                intent.provider !== initial.provider
            ) {
                throw new Error(
                    'Immutable payment association changed.',
                );
            }

            const payment = await lockFinancialPayment(
                intent.paymentId,
                connection,
            );

            if (
                !payment ||
                payment.methodCode !== intent.method
            ) {
                throw new Error('Financial payment mismatch.');
            }

            const settlement = calculateOnlineSettlement({
                intent,
                invoice,
                payment,
                evidence: verified,
            });

            await assertNoExistingAllocation(
                payment.id,
                connection,
            );

            await assertNoExistingReceipt(
                payment.id,
                connection,
            );

            await executeMutation(
                `UPDATE payments
                 SET status = 'completed',
                     provider_reference = ?,
                     verified_by_admin_id = NULL,
                     paid_at = UTC_TIMESTAMP(6),
                     verified_at = UTC_TIMESTAMP(6),
                     row_version = row_version + 1
                 WHERE id = ?
                   AND status = 'pending'`,
                [
                    settlement.providerReference,
                    payment.id,
                ],
                connection,
            );

            await insertOnlineAllocation(
                {
                    paymentId: payment.id,
                    invoiceId: invoice.id,
                    amount: settlement.amount,
                },
                connection,
            );

            await updateInvoiceBalance(
                {
                    invoiceId: invoice.id,
                    paidAmount: settlement.paidAmount,
                    status: settlement.nextStatus,
                },
                connection,
            );

            if (
                settlement.previousStatus !==
                settlement.nextStatus
            ) {
                await insertInvoiceHistory(
                    {
                        invoiceId: invoice.id,
                        administratorId: null,
                        previousStatus:
                            settlement.previousStatus,
                        newStatus:
                            settlement.nextStatus,
                        reason:
                            'Independently verified online payment',
                    },
                    connection,
                );
            }

            const receipt = await insertOnlineReceipt(
                {
                    payment,
                    invoice,
                    intent,
                    settlement,
                },
                connection,
            );

            await executeMutation(
                `UPDATE online_payment_intents
                 SET status = 'verified',
                     provider_reference = ?,
                     verification_evidence_json = ?,
                     verified_at = UTC_TIMESTAMP(6),
                     settled_at = UTC_TIMESTAMP(6),
                     checkout_url = NULL,
                     review_reason = NULL,
                     next_reconciliation_at = NULL,
                     row_version = row_version + 1
                 WHERE id = ?
                   AND status IN (
                       'pending',
                       'uncertain',
                       'review_required'
                   )`,
                [
                    settlement.providerReference,
                    JSON.stringify({
                        provider: 'paystack',
                        reference:
                            settlement.providerReference,
                        amountMinor:
                            settlement.amountMinor,
                        currency:
                            settlement.currency,
                    }),
                    intent.id,
                ],
                connection,
            );

            // Audit must use the same transaction.
            // The audit adapter must represent a system
            // actor without fabricating an administrator.

            await writeAudit(
                {
                    actorType: 'system',
                    operation: 'online_payment_verified',
                    paymentPublicId: payment.publicId,
                    invoicePublicId: invoice.publicId,
                    intentPublicId: intent.publicId,
                    receiptPublicId: receipt.publicId,
                    amount: settlement.amount,
                    currency: settlement.currency,
                    provider: intent.provider,
                },
                connection,
            );

            const completed =
                await findOnlinePaymentIntent(
                    paymentPublicId,
                    connection,
                );

            if (completed?.status !== 'verified') {
                throw new Error(
                    'Financial settlement did not complete.',
                );
            }

            await publishBusinessNotification({
                eventName: getOnlinePaymentNotificationEvent(
                    intent.mode,
                ),
                clientId: payment.clientId,
                subjectPublicId: payment.publicId,
            }, connection);

            return completed;
        });
    }

    return Object.freeze({
        settleVerifiedPayment,
    });
}
