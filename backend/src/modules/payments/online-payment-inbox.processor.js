import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeInboxEvent,
} from './online-payment-inbox.policy.js';

export function createPaymentInboxProcessor({
    selectOne = queryOne,
    mutate = executeMutation,
} = {}) {
    return async function applyEvent(input, connection) {
        if (
            !connection ||
            typeof connection.execute !== 'function'
        ) {
            throw new Error('Webhook transaction required.');
        }

        const event = normalizeInboxEvent(input);

        const intent = await selectOne(
            `SELECT
                op.id,
                op.status,
                op.method_code AS method,
                op.provider_code AS provider,
                op.provider_environment AS mode,
                op.provider_reference AS providerReference,
                op.merchant_reference AS merchantReference,
                op.callback_evidence_json AS callbackEvidence,
                p.reference AS paymentReference
             FROM online_payment_intents op
             INNER JOIN payments p
                 ON p.id = op.payment_id
             WHERE op.provider_code = ?
               AND op.provider_environment = ?
               AND (
                   op.provider_reference = ?
                   OR (
                       op.provider_code = 'paystack'
                       AND p.reference = ?
                   )
               )
             LIMIT 1
             FOR UPDATE`,
            [
                event.provider,
                event.mode,
                event.reference,
                event.reference,
            ],
            connection,
        );

        if (!intent) {
            // An authenticated event may arrive before the
            // provider initiation response is persisted.
            // Do not mark it processed or fabricate a payment.

            throw new Error('Payment correlation pending.');
        }

        if (intent.status === 'verified') {
            return;
        }

        if (
            !['pending', 'uncertain', 'review_required']
                .includes(intent.status)
        ) {
            throw new Error('Payment state not ready for processing.');
        }

        if (event.provider === 'mpesa') {
            if (
                intent.method !== 'mpesa' ||
                intent.providerReference !== event.reference ||
                intent.merchantReference !==
                    event.evidence.merchantRequestId
            ) {
                throw new Error('Mobile callback correlation failed.');
            }

            const previous =
                typeof intent.callbackEvidence === 'string'
                    ? JSON.parse(intent.callbackEvidence)
                    : intent.callbackEvidence;

            if (previous) {
                for (const key of Object.keys(event.evidence)) {
                    if (
                        (previous[key] ?? null) !==
                        (event.evidence[key] ?? null)
                    ) {
                        throw new Error(
                            'Conflicting mobile callback evidence.',
                        );
                    }
                }
            }

            const result = await mutate(
                `UPDATE online_payment_intents
                 SET callback_evidence_json = ?,
                     next_reconciliation_at = UTC_TIMESTAMP(6),
                     row_version = row_version + 1
                 WHERE id = ?`,
                [
                    JSON.stringify(event.evidence),
                    intent.id,
                ],
                connection,
            );

            if (result.affectedRows !== 1) {
                throw new Error('Callback evidence not persisted.');
            }

            return;
        }

        if (
            intent.method !== 'card' ||
            event.signatureVerified !== true
        ) {
            throw new Error('Card event verification required.');
        }

        const result = await mutate(
            `UPDATE online_payment_intents
             SET next_reconciliation_at = UTC_TIMESTAMP(6),
                 row_version = row_version + 1
             WHERE id = ?`,
            [intent.id],
            connection,
        );

        if (result.affectedRows !== 1) {
            throw new Error('Reconciliation scheduling failed.');
        }

        // No payment is marked paid here.
        // No invoice balance is modified.
        // Independent provider verification remains mandatory.
    };
}