import {
    randomUUID,
} from 'node:crypto';

import {
    assertPaymentTransition,
} from './online-payment.policy.js';

const projection = `
    op.id,
    op.public_id AS publicId,
    op.payment_id AS paymentId,
    op.invoice_id AS invoiceId,
    op.client_id AS clientId,
    op.method_code AS method,
    op.provider_code AS provider,
    op.provider_environment AS mode,
    op.idempotency_key AS idempotencyKey,
    op.request_hash AS requestHash,
    op.merchant_reference AS merchantReference,
    op.provider_reference AS providerReference,
    op.amount_minor AS amountMinor,
    op.currency,
    op.status,
    op.checkout_url AS checkoutUrl,
    op.callback_evidence_json AS callbackEvidence,
    op.review_reason AS reviewReason,
    op.row_version AS rowVersion,
    p.reference
`;

function requireExecutor(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new Error('Database executor required.');
    }

    return executor;
}

function normalize(row) {
    if (!row) {
        return null;
    }

    const amountMinor = Number(row.amountMinor);

    if (
        !Number.isSafeInteger(amountMinor) ||
        amountMinor <= 0
    ) {
        throw new Error('Invalid stored payment amount.');
    }

    let callbackEvidence = row.callbackEvidence;

    if (typeof callbackEvidence === 'string') {
        callbackEvidence = JSON.parse(callbackEvidence);
    }

    return {
        ...row,
        amountMinor,
        callbackEvidence,
    };
}

export async function findOnlinePaymentIntent(
    publicId,
    executor,
    { lock = false } = {},
) {
    const db = requireExecutor(executor);

    const [rows] = await db.execute(
        `
        SELECT ${projection}
        FROM online_payment_intents op
        INNER JOIN payments p ON p.id = op.payment_id
        WHERE op.public_id = ?
        LIMIT 1
        ${lock ? 'FOR UPDATE' : ''}
        `,
        [publicId],
    );

    return normalize(rows[0]);
}

export async function findOwnedOnlinePaymentIntent(
    publicId,
    clientId,
    executor,
) {
    const db = requireExecutor(executor);

    const [rows] = await db.execute(
        `
        SELECT ${projection}
        FROM online_payment_intents op
        INNER JOIN payments p ON p.id = op.payment_id
        WHERE op.public_id = ?
          AND op.client_id = ?
        LIMIT 1
        `,
        [publicId, clientId],
    );

    return normalize(rows[0]);
}

export async function findOnlinePaymentByIdempotency(
    clientId,
    idempotencyKey,
    executor,
    { lock = false } = {},
) {
    const db = requireExecutor(executor);

    const [rows] = await db.execute(
        `
        SELECT ${projection}
        FROM online_payment_intents op
        INNER JOIN payments p ON p.id = op.payment_id
        WHERE op.client_id = ?
          AND op.idempotency_key = ?
        LIMIT 1
        ${lock ? 'FOR UPDATE' : ''}
        `,
        [clientId, idempotencyKey],
    );

    return normalize(rows[0]);
}

export async function findOnlinePaymentByProviderReference(
    provider,
    mode,
    reference,
    executor,
) {
    const db = requireExecutor(executor);

    if (
        !['paystack', 'mpesa'].includes(provider) ||
        !['sandbox', 'production'].includes(mode) ||
        typeof reference !== 'string' ||
        !/^[A-Za-z0-9_.=-]{1,100}$/.test(reference)
    ) {
        throw new Error('Invalid payment correlation attributes.');
    }

    const [rows] = await db.execute(
        `
        SELECT ${projection}
        FROM online_payment_intents op
        INNER JOIN payments p ON p.id = op.payment_id
        WHERE op.provider_code = ?
          AND op.provider_environment = ?
          AND (
              op.provider_reference = ?
              OR (
                  op.provider_code = 'paystack'
                  AND op.provider_reference IS NULL
                  AND op.status IN (
                      'initiating',
                      'pending',
                      'uncertain'
                  )
                  AND p.reference = ?
              )
          )
        LIMIT 2
        `,
        [provider, mode, reference, reference],
    );

    if (rows.length > 1) {
        throw new Error('Conflicting payment provider correlation.');
    }

    const payment = normalize(rows[0]);

    if (!payment) {
        return null;
    }

    if (
        payment.provider !== provider ||
        payment.mode !== mode
    ) {
        throw new Error('Payment correlation mismatch.');
    }

    if (payment.providerReference === null) {
        if (
            provider !== 'paystack' ||
            payment.reference !== reference ||
            ![
                'initiating',
                'pending',
                'uncertain',
            ].includes(payment.status)
        ) {
            throw new Error('Invalid merchant reference fallback.');
        }

        return {
            ...payment,
            providerReference: reference,
        };
    }

    if (payment.providerReference !== reference) {
        throw new Error('Payment reference mismatch.');
    }

    return payment;
}

export async function insertOnlinePaymentIntent(
    input,
    executor,
) {
    const db = requireExecutor(executor);

    if (
        !Number.isSafeInteger(input.amountMinor) ||
        input.amountMinor <= 0 ||
        !/^[a-f0-9]{64}$/.test(input.requestHash) ||
        !/^[A-Za-z0-9_-]{16,100}$/.test(input.idempotencyKey)
    ) {
        throw new Error('Invalid payment intent.');
    }

    const publicId = input.publicId || randomUUID();

    await db.execute(
        `
        INSERT INTO online_payment_intents (
            public_id,
            payment_id,
            invoice_id,
            client_id,
            method_code,
            provider_code,
            provider_environment,
            idempotency_key,
            request_hash,
            amount_minor,
            currency,
            status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created')
        `,
        [
            publicId,
            input.paymentId,
            input.invoiceId,
            input.clientId,
            input.method,
            input.provider,
            input.mode,
            input.idempotencyKey,
            input.requestHash,
            input.amountMinor,
            input.currency,
        ],
    );

    return findOnlinePaymentIntent(
        publicId,
        executor,
    );
}

export async function getReservedInvoiceAmount(
    invoiceId,
    executor,
) {
    const db = requireExecutor(executor);

    // Caller must hold the invoice row lock.

    const [rows] = await db.execute(
        `
        SELECT amount_minor AS amountMinor
        FROM online_payment_intents
        WHERE invoice_id = ?
          AND status IN (
              'created',
              'initiating',
              'pending',
              'uncertain',
              'review_required'
          )
        ORDER BY id
        FOR UPDATE
        `,
        [invoiceId],
    );

    let total = 0n;

    for (const row of rows) {
        const reserved = BigInt(row.amountMinor);

        if (reserved <= 0n) {
            throw new Error('Invalid payment reservation.');
        }

        total += reserved;
    }

    if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('Reserved amount exceeds supported range.');
    }

    const amount = Number(total);

    if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new Error('Invalid reserved invoice amount.');
    }

    return amount;
}

export async function claimOnlinePaymentInitiation(
    publicId,
    executor,
) {
    const db = requireExecutor(executor);

    const [result] = await db.execute(
        `
        UPDATE online_payment_intents
        SET status = 'initiating',
            initiated_at = CURRENT_TIMESTAMP(6),
            row_version = row_version + 1
        WHERE public_id = ?
          AND status = 'created'
        `,
        [publicId],
    );

    return result.affectedRows === 1;
}

export async function saveOnlinePaymentInitiation(
    publicId,
    result,
    executor,
) {
    const db = requireExecutor(executor);

    if (
        typeof result.providerReference !== 'string' ||
        result.providerReference.length === 0 ||
        result.providerReference.length > 200
    ) {
        throw new Error('Invalid provider reference.');
    }

    if (result.checkoutUrl) {
        const url = new URL(result.checkoutUrl);

        if (
            url.protocol !== 'https:' ||
            url.hostname !== 'checkout.paystack.com' ||
            url.username ||
            url.password ||
            url.port ||
            url.href.length > 2048
        ) {
            throw new Error('Invalid checkout URL.');
        }
    }

    const [updated] = await db.execute(
        `
        UPDATE online_payment_intents
        SET status = 'pending',
            provider_reference = ?,
            merchant_reference = ?,
            checkout_url = ?,
            next_reconciliation_at = DATE_ADD(
                CURRENT_TIMESTAMP(6),
                INTERVAL 1 MINUTE
            ),
            row_version = row_version + 1
        WHERE public_id = ?
          AND status = 'initiating'
          AND provider_code = ?
        `,
        [
            result.providerReference,
            result.merchantReference ?? null,
            result.checkoutUrl ?? null,
            publicId,
            result.provider,
        ],
    );

    if (updated.affectedRows !== 1) {
        throw new Error('Payment initiation state changed.');
    }

    return findOnlinePaymentIntent(
        publicId,
        executor,
    );
}

export async function transitionOnlinePaymentIntent(
    publicId,
    from,
    to,
    reason,
    executor,
) {
    assertPaymentTransition(from, to);

    // Financial completion is reserved for the dedicated
    // transactional settlement operation.

    if (to === 'verified' || to === 'failed') {
        throw new Error(
            'Dedicated financial completion operation required.',
        );
    }

    const db = requireExecutor(executor);

    const [result] = await db.execute(
        `
        UPDATE online_payment_intents
        SET status = ?,
            review_reason = ?,
            checkout_url = NULL,
            next_reconciliation_at = DATE_ADD(
                CURRENT_TIMESTAMP(6),
                INTERVAL 5 MINUTE
            ),
            row_version = row_version + 1
        WHERE public_id = ?
          AND status = ?
        `,
        [
            to,
            reason ?? null,
            publicId,
            from,
        ],
    );

    return result.affectedRows === 1;
}

export async function listReconciliationCandidates(
    executor,
    limit = 25,
) {
    const db = requireExecutor(executor);

    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new Error('Invalid reconciliation limit.');
    }

    const [rows] = await db.execute(
        `
        SELECT ${projection}
        FROM online_payment_intents op
        INNER JOIN payments p ON p.id = op.payment_id
        WHERE op.status IN ('pending', 'uncertain')
          AND op.next_reconciliation_at IS NOT NULL
          AND op.next_reconciliation_at <= CURRENT_TIMESTAMP(6)
        ORDER BY op.next_reconciliation_at ASC, op.id ASC
        LIMIT ${limit}
        `,
    );

    return rows.map(normalize);
}
