import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
    createWebhookIdentity,
} from './online-payment-webhook.policy.js';

import {
    normalizeInboxEvent,
    classifyInboxDuplicate,
    assertInboxBatchLimit,
} from './online-payment-inbox.policy.js';

import {
    createPaymentInboxApplication,
} from './online-payment-inbox.composition.js';

import {
    createPaymentInboxProcessor,
} from './online-payment-inbox.processor.js';

import {
    createPaystackProvider,
} from './providers/paystack.provider.js';

import {
    parsePaystackWebhook,
} from './online-payment.callbacks.js';

const card = {
    provider: 'paystack',
    mode: 'sandbox',
    eventType: 'charge.success',
    reference: 'synthetic-card-reference',
    signatureVerified: true,
    evidence: {
        providerReference: 'synthetic-card-reference',
        privateCardData: 'must-not-be-persisted',
    },
};

card.identity = createWebhookIdentity(card);

const normalized = normalizeInboxEvent(card);

assert.equal(normalized.payloadHash.length, 64);
assert.equal(
    normalized.evidence.privateCardData,
    undefined,
);

assert.throws(() => normalizeInboxEvent({
    ...card,
    signatureVerified: false,
}));

assert.throws(() => normalizeInboxEvent({
    ...card,
    identity: 'incorrect',
}));

const existing = {
    provider: normalized.provider,
    externalEventId: normalized.identity,
    payloadHash: normalized.payloadHash,
};

assert.equal(
    classifyInboxDuplicate(existing, normalized),
    'duplicate',
);

assert.equal(
    classifyInboxDuplicate(existing, {
        ...normalized,
        payloadHash: '0'.repeat(64),
    }),
    'conflict',
);

assert.throws(() => assertInboxBatchLimit(0));
assert.throws(() => assertInboxBatchLimit(101));

console.log('INBOX_IDENTITY_VERIFIED=true');
console.log('SANITIZED_PAYLOAD_VERIFIED=true');
console.log('CONFLICT_DETECTION_VERIFIED=true');

const syntheticSecret = 'sk_test_offline_contract_only';

const provider = createPaystackProvider({
    enabled: true,
    baseUrl: 'https://api.paystack.co',
    secretKey: syntheticSecret,
    callbackUrl: 'https://example.invalid/payment-return',
}, {
    timeoutMs: 1000,
    fetchImpl: async () => {
        throw new Error('Network access forbidden in offline test.');
    },
});

const rawBody = Buffer.from(JSON.stringify({
    event: 'charge.success',
    data: {
        reference: card.reference,
    },
}));

const signature = createHmac(
    'sha512',
    syntheticSecret,
).update(rawBody).digest('hex');

assert.equal(
    provider.authenticateWebhook(rawBody, signature),
    true,
);

assert.equal(
    provider.authenticateWebhook(
        Buffer.from('{}'),
        signature,
    ),
    false,
);

const parsed = parsePaystackWebhook(
    provider,
    rawBody,
    signature,
);

assert.equal(parsed.reference, card.reference);

assert.throws(() => parsePaystackWebhook(
    provider,
    rawBody,
    '0'.repeat(128),
));

console.log('REAL_HMAC_IMPLEMENTATION_VERIFIED=true');

const registry = {
    enabled: true,
    mode: 'sandbox',
    has: method => method === 'card',
    get: () => provider,
};

const paymentRepository = {
    async findPaymentByProviderReference() {
        return null;
    },
};

let executions = 0;

const inbox = {
    async enqueueUnique() {
        return {
            inserted: false,
            conflict: true,
        };
    },

    async processBatch() {
        executions++;
        return { processed: 1 };
    },
};

const disabled = createPaymentInboxApplication({
    registry,
    paymentRepository,
    inbox,
});

assert.equal(disabled.ready, false);
assert.equal((await disabled.run()).skipped, true);
assert.equal(executions, 0);

const enabled = createPaymentInboxApplication({
    registry,
    paymentRepository,
    inbox,
    enabled: true,
});

await assert.rejects(() =>
    enabled.webhook.receivePaystack({
        rawBody,
        signature,
    }),
);

assert.equal(
    (await enabled.run()).processed,
    1,
);

assert.equal(executions, 1);

console.log('DISABLED_WORKER_VERIFIED=true');
console.log('CONFLICT_PROPAGATION_VERIFIED=true');

const statements = [];

const connection = {
    execute() {
        throw new Error('Real database access forbidden.');
    },
};

const applyEvent = createPaymentInboxProcessor({
    selectOne: async (sql, parameters, executor) => {
        assert.equal(executor, connection);

        return {
            id: 1,
            status: 'pending',
            method: 'card',
            provider: 'paystack',
            mode: 'sandbox',
            providerReference: card.reference,
        };
    },

    mutate: async (sql, parameters, executor) => {
        assert.equal(executor, connection);

        statements.push(sql);

        return { affectedRows: 1 };
    },
});

await applyEvent(normalized, connection);

assert.equal(statements.length, 1);
assert.match(
    statements[0],
    /next_reconciliation_at/,
);

assert.doesNotMatch(
    statements[0],
    /SET\s+status\s*=\s*'verified'/i,
);

assert.doesNotMatch(
    statements[0],
    /UPDATE\s+invoices/i,
);

console.log('TRANSACTION_PROPAGATION_VERIFIED=true');
console.log('NO_DIRECT_WEBHOOK_SETTLEMENT_VERIFIED=true');
console.log('OFFLINE_INBOX_CONTRACTS_VERIFIED=true');