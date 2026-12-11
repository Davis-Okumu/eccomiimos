import {
    queryRows,
} from '../../database/index.js';

import {
    assertAdmin,
} from '../invoices/finance.shared.js';

function normalizeCount(value) {
    const count = String(value);

    if (!/^\d+$/.test(count)) {
        throw new Error('Invalid payment operations count.');
    }

    return count;
}

export async function getPaymentOperationsSummary(
    auth,
    { query = queryRows } = {},
) {
    assertAdmin(auth, 'payments', 'read');

    const intents = await query(
        `
        SELECT provider_code AS provider,
            provider_environment AS mode,
            CASE
                WHEN status IN (
                    'created',
                    'initiating',
                    'pending',
                    'uncertain',
                    'verified',
                    'review_required',
                    'failed'
                ) THEN status
                ELSE 'other'
            END AS status,
            CAST(COUNT(*) AS CHAR) AS count
        FROM online_payment_intents
        WHERE provider_code IN ('mpesa', 'paystack')
        GROUP BY provider_code, provider_environment, status
        `,
        [],
    );

    const inbox = await query(
        `
        SELECT
            provider,
            CASE
                WHEN failure_code = 'QUARANTINED'
                    THEN 'quarantined'
                WHEN status = 'pending'
                     AND attempt_count >= 10
                    THEN 'exhausted'
                WHEN status = 'pending'
                     AND failure_code = 'CORRELATION_PENDING'
                    THEN 'retry_wait'
                WHEN status = 'pending'
                     AND failure_code IS NULL
                    THEN 'pending'
                WHEN status IN ('processed', 'completed')
                    THEN 'processed'
                ELSE 'other'
            END AS category,
            CAST(COUNT(*) AS CHAR) AS count
        FROM payment_webhook_events
        WHERE provider IN ('mpesa', 'paystack')
        GROUP BY provider, category
        `,
        [],
    );

    return Object.freeze({
        scope: 'all_payment_environments',
        generatedAt: new Date().toISOString(),
        intents: intents.map(row => ({
            provider: row.provider,
            mode: row.mode,
            status: row.status,
            count: normalizeCount(row.count),
        })),
        inbox: inbox.map(row => ({
            provider: row.provider,
            category: row.category,
            count: normalizeCount(row.count),
        })),
    });
}