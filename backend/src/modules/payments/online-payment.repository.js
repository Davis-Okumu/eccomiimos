import { randomUUID } from 'node:crypto';

import {
    withTransaction,
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    lockInvoice,
} from '../invoices/invoice.repository.js';

import {
    lockPaymentMethod,
} from './payment.repository.js';

import {
    assertPaymentAmount,
    assertOnlinePaymentMethod,
    minorToDecimal,
} from './online-payment.policy.js';

import {
    storedAmountToMinor,
} from './online-payment-settlement.policy.js';

import {
    findOnlinePaymentIntent,
    findOwnedOnlinePaymentIntent,
    findOnlinePaymentByIdempotency,
    findOnlinePaymentByProviderReference,
    insertOnlinePaymentIntent,
    getReservedInvoiceAmount,
    claimOnlinePaymentInitiation,
    saveOnlinePaymentInitiation,
    transitionOnlinePaymentIntent,
    listReconciliationCandidates,
} from './online-payment-intent.repository.js';

import {
    createOnlineSettlementRepository,
} from './online-payment-settlement.repository.js';

function assertSameRequest(existing, input) {
    if (
        existing.requestHash !== input.requestHash ||
        existing.method !== input.method ||
        existing.amountMinor !== input.amountMinor ||
        existing.mode !== input.mode ||
        existing.currency !== input.currency
    ) {
        throw new Error('Idempotency request mismatch.');
    }
}

function assertEligibleInvoice(invoice, input) {
    if (
        !invoice ||
        String(invoice.clientId) !== String(input.clientId)
    ) {
        throw new Error('Invoice not found.');
    }

    if (
        invoice.propertySaleId !== null ||
        invoice.currency !== 'KES' ||
        ![
            'issued',
            'partially_paid',
            'overdue',
        ].includes(invoice.status)
    ) {
        throw new Error(
            'Invoice is not eligible for online payment.',
        );
    }
}

export function calculateAvailableBalance({
    totalAmount,
    paidAmount,
    reservedMinor,
}) {
    const total = storedAmountToMinor(totalAmount);
    const paid = storedAmountToMinor(paidAmount);

    if (
        !Number.isSafeInteger(reservedMinor) ||
        reservedMinor < 0 ||
        paid > total
    ) {
        throw new Error('Invalid financial balance.');
    }

    return Math.max(0, total - paid - reservedMinor);
}

export function createOnlinePaymentRepository({
    registry,
    writeAudit,
}) {
    const settlement = createOnlineSettlementRepository({
        registry,
        writeAudit,
    });

    async function reservePayment(input) {
        assertOnlinePaymentMethod(input.method);

        if (!['card', 'mpesa'].includes(input.method)) {
            throw new Error(
                'Provider settlement is unavailable.',
            );
        }

        if (
            registry.enabled !== true ||
            registry.mode !== input.mode ||
            input.currency !== 'KES'
        ) {
            throw new Error('Payment configuration mismatch.');
        }

        const selectedProvider = registry.get(input.method);

        if (selectedProvider.id !== 'paystack') {
            throw new Error(
                'Provider settlement is unavailable.',
            );
        }

        if (
            !/^[A-Za-z0-9_-]{16,100}$/.test(
                input.idempotencyKey,
            ) ||
            !/^[a-f0-9]{64}$/.test(input.requestHash)
        ) {
            throw new Error('Invalid idempotency attributes.');
        }

        return withTransaction(async connection => {
            // Serialize reservations belonging to the same
            // customer before locking the target invoice.

            const client = await queryOne(
                `SELECT id
                 FROM clients
                 WHERE id = ?
                 FOR UPDATE`,
                [input.clientId],
                connection,
            );

            if (!client) {
                throw new Error('Customer not found.');
            }

            const invoice = await lockInvoice(
                input.invoicePublicId,
                connection,
            );

            if (
                !invoice ||
                String(invoice.clientId) !==
                    String(input.clientId)
            ) {
                throw new Error('Invoice not found.');
            }

            const existing =
                await findOnlinePaymentByIdempotency(
                    input.clientId,
                    input.idempotencyKey,
                    connection,
                    { lock: true },
                );

            if (existing) {
                assertSameRequest(existing, input);

                if (existing.provider !== selectedProvider.id) {
                    throw new Error(
                        'Idempotency provider mismatch.',
                    );
                }

                if (
                    String(existing.invoiceId) !==
                    String(invoice.id)
                ) {
                    throw new Error(
                        'Idempotency invoice mismatch.',
                    );
                }

                return {
                    ...existing,
                    eligibleAmountMinor:
                        existing.amountMinor,
                };
            }

            assertEligibleInvoice(invoice, input);

            const method = await lockPaymentMethod(
                input.method,
                connection,
            );

            if (!method) {
                throw new Error(
                    'Payment method is not provisioned.',
                );
            }

            // Environment configuration controls online
            // availability. The legacy is_active flag
            // continues to control manual recording.

            const reservedMinor =
                await getReservedInvoiceAmount(
                    invoice.id,
                    connection,
                );

            const availableMinor =
                calculateAvailableBalance({
                    totalAmount: invoice.totalAmount,
                    paidAmount: invoice.paidAmount,
                    reservedMinor,
                });

            assertPaymentAmount({
                method: input.method,
                amountMinor: input.amountMinor,
                outstandingMinor: availableMinor,
                ...input.limits,
            });

            const paymentPublicId = randomUUID();

            const inserted = await executeMutation(
                `INSERT INTO payments (
                    public_id,
                    client_id,
                    payment_method_id,
                    reference,
                    amount,
                    currency,
                    status
                 ) VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
                [
                    paymentPublicId,
                    input.clientId,
                    method.id,
                    input.reference,
                    minorToDecimal(input.amountMinor),
                    input.currency,
                ],
                connection,
            );

            const intent = await insertOnlinePaymentIntent(
                {
                    paymentId: inserted.insertId,
                    invoiceId: invoice.id,
                    clientId: input.clientId,
                    method: input.method,
                    provider: 'paystack',
                    mode: input.mode,
                    idempotencyKey: input.idempotencyKey,
                    requestHash: input.requestHash,
                    amountMinor: input.amountMinor,
                    currency: input.currency,
                },
                connection,
            );

            return {
                ...intent,
                eligibleAmountMinor: availableMinor,
            };
        });
    }

    async function claimInitiation(publicId) {
        return withTransaction(async connection => {
            const claimed =
                await claimOnlinePaymentInitiation(
                    publicId,
                    connection,
                );

            if (!claimed) {
                return false;
            }

            const intent = await findOnlinePaymentIntent(
                publicId,
                connection,
            );

            if (!intent) {
                throw new Error('Payment intent not found.');
            }

            await executeMutation(
                `INSERT INTO payment_attempts (
                    public_id,
                    payment_id,
                    attempt_number,
                    provider,
                    status
                 ) VALUES (?, ?, 1, ?, 'pending')`,
                [
                    randomUUID(),
                    intent.paymentId,
                    intent.provider,
                ],
                connection,
            );

            return true;
        });
    }

    async function saveInitiation(publicId, result) {
        return withTransaction(async connection => {
            const intent = await findOnlinePaymentIntent(
                publicId,
                connection,
                { lock: true },
            );

            if (!intent || intent.status !== 'initiating') {
                throw new Error('Payment state changed.');
            }

            if (
                result.provider !== intent.provider ||
                result.status !== 'pending' ||
                result.providerReference !== intent.reference
            ) {
                throw new Error(
                    'Provider initiation response mismatch.',
                );
            }

            const updated =
                await saveOnlinePaymentInitiation(
                    publicId,
                    result,
                    connection,
                );

            const attempt = await executeMutation(
                `UPDATE payment_attempts
                 SET provider_request_id = ?,
                     provider_checkout_id = ?
                 WHERE payment_id = ?
                   AND attempt_number = 1`,
                [
                    result.merchantReference ?? null,
                    result.providerReference,
                    intent.paymentId,
                ],
                connection,
            );

            if (attempt.affectedRows !== 1) {
                throw new Error('Payment attempt missing.');
            }

            return updated;
        });
    }

    async function changeState(publicId, status, reason) {
        return withTransaction(async connection => {
            const intent = await findOnlinePaymentIntent(
                publicId,
                connection,
                { lock: true },
            );

            if (!intent) {
                throw new Error('Payment intent not found.');
            }

            if (intent.status === status) {
                return intent;
            }

            if (intent.status === 'verified') {
                return intent;
            }

            const changed =
                await transitionOnlinePaymentIntent(
                    publicId,
                    intent.status,
                    status,
                    reason,
                    connection,
                );

            if (!changed) {
                throw new Error('Payment state changed.');
            }

            return findOnlinePaymentIntent(
                publicId,
                connection,
            );
        });
    }

    async function markUncertain(publicId, reason) {
        return changeState(
            publicId,
            'uncertain',
            reason,
        );
    }

    async function markReviewRequired(publicId, reason) {
        return changeState(
            publicId,
            'review_required',
            reason,
        );
    }

    async function findOwnedPayment(publicId, clientId) {
        return withTransaction(connection =>
            findOwnedOnlinePaymentIntent(
                publicId,
                clientId,
                connection,
            ),
        );
    }

    async function findPaymentByProviderReference(
        provider,
        mode,
        reference,
    ) {
        return withTransaction(connection =>
            findOnlinePaymentByProviderReference(
                provider,
                mode,
                reference,
                connection,
            ),
        );
    }

    async function saveCallbackEvidence(
        publicId,
        evidence,
    ) {
        return withTransaction(async connection => {
            const intent = await findOnlinePaymentIntent(
                publicId,
                connection,
                { lock: true },
            );

            if (
                !intent ||
                intent.method !== 'mpesa' ||
                intent.provider !== 'mpesa' ||
                evidence.provider !== 'mpesa' ||
                evidence.checkoutRequestId !==
                    intent.providerReference ||
                evidence.merchantRequestId !==
                    intent.merchantReference
            ) {
                throw new Error('Callback correlation failed.');
            }

            if (intent.status === 'verified') {
                return intent;
            }

            // Retain only normalized callback evidence.
            // This operation cannot authorize settlement.

            const sanitized = {
                provider: 'mpesa',
                checkoutRequestId:
                    evidence.checkoutRequestId,
                merchantRequestId:
                    evidence.merchantRequestId,
                resultCode: evidence.resultCode,
                successful: evidence.successful === true,
                amountMinor: evidence.amountMinor ?? null,
                receiptNumber: evidence.receiptNumber ?? null,
            };

            if (intent.callbackEvidence) {
                if (
                    JSON.stringify(intent.callbackEvidence) !==
                    JSON.stringify(sanitized)
                ) {
                    throw new Error(
                        'Conflicting callback evidence.',
                    );
                }

                return intent;
            }

            await executeMutation(
                `UPDATE online_payment_intents
                 SET callback_evidence_json = ?,
                     row_version = row_version + 1
                 WHERE id = ?`,
                [
                    JSON.stringify(sanitized),
                    intent.id,
                ],
                connection,
            );

            return findOnlinePaymentIntent(
                publicId,
                connection,
            );
        });
    }

    async function recoverInterruptedInitiations() {
        return withTransaction(async connection => {
            // A process may terminate after claiming an
            // initiation but before saving the provider result.
            //
            // Never repeat the provider initiation.
            // Preserve the reservation and move the payment
            // to independent provider reconciliation.

            const result = await executeMutation(
                `UPDATE online_payment_intents
                 SET status = 'uncertain',
                     review_reason =
                         'INTERRUPTED_PROVIDER_INITIATION',
                     checkout_url = NULL,
                     next_reconciliation_at =
                         UTC_TIMESTAMP(6),
                     row_version = row_version + 1
                 WHERE status = 'initiating'
                   AND initiated_at IS NOT NULL
                   AND initiated_at <= DATE_SUB(
                       UTC_TIMESTAMP(6),
                       INTERVAL 15 MINUTE
                   )`,
                [],
                connection,
            );

            return {
                recovered: result.affectedRows,
            };
        });
    }

    async function getReconciliationCandidates(limit = 25) {
        return withTransaction(connection =>
            listReconciliationCandidates(
                connection,
                limit,
            ),
        );
    }

    async function deferReconciliation(publicId) {
        return withTransaction(connection =>
            executeMutation(
                `UPDATE online_payment_intents
                 SET reconciliation_attempts =
                         reconciliation_attempts + 1,
                     last_reconciliation_at =
                         UTC_TIMESTAMP(6),
                     next_reconciliation_at =
                         DATE_ADD(
                             UTC_TIMESTAMP(6),
                             INTERVAL 5 MINUTE
                         )
                 WHERE public_id = ?
                   AND status IN ('pending', 'uncertain')`,
                [publicId],
                connection,
            ),
        );
    }

    return Object.freeze({
        reservePayment,
        claimInitiation,
        saveInitiation,
        markUncertain,
        markReviewRequired,
        findOwnedPayment,
        findPaymentByProviderReference,
        saveCallbackEvidence,
        recoverInterruptedInitiations,
        getReconciliationCandidates,
        deferReconciliation,
        settleVerifiedPayment:
            settlement.settleVerifiedPayment,
    });
}
