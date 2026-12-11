import assert from 'node:assert/strict';

import {
    classifyProcessingFailure,
    nextFailureDisposition,
} from './online-payment-processing.policy.js';

import {
    createPaymentOperations,
} from './online-payment-operations.service.js';

import {
    composePaymentOperations,
} from './online-payment-operations.composition.js';

import {
    createPaymentInboxRepository,
} from './online-payment-inbox.repository.js';

import {
    createWebhookIdentity,
} from './online-payment-webhook.policy.js';

import {
    normalizeInboxEvent,
} from './online-payment-inbox.policy.js';

assert.equal(
    classifyProcessingFailure(
        new Error('Payment correlation pending.'),
    ).retryable,
    true,
);

assert.equal(
    classifyProcessingFailure(
        new Error('Stored webhook integrity mismatch.'),
    ).retryable,
    false,
);

assert.equal(
    classifyProcessingFailure(
        new Error('Unexpected database failure'),
    ),
    null,
);

assert.deepEqual(
    nextFailureDisposition({
        attemptCount: 9,
        retryable: true,
    }),
    {
        attemptCount: 10,
        quarantined: true,
    },
);

assert.equal(
    nextFailureDisposition({
        attemptCount: 0,
        retryable: false,
    }).quarantined,
    true,
);

console.log('FAILURE_CLASSIFICATION_VERIFIED=true');

const input = {
    provider: 'paystack',
    mode: 'sandbox',
    eventType: 'charge.success',
    reference: 'offline-reference',
    signatureVerified: true,
    evidence: {
        providerReference: 'offline-reference',
    },
};

input.identity = createWebhookIdentity(input);

const event = normalizeInboxEvent(input);
const statements = [];

const connection = {
    async execute(sql) {
        statements.push(sql);
        return [];
    },
};

let available = true;

const repository = createPaymentInboxRepository({
    transaction: async operation => operation(connection),

    selectOne: async (sql, parameters, executor) => {
        assert.equal(executor, connection);

        if (!available) return null;

        available = false;

        return {
            id: 1,
            provider: event.provider,
            externalEventId: event.identity,
            payloadHash: event.payloadHash,
            payload: event,
            signatureVerified: 1,
            attemptCount: 0,
        };
    },

    mutate: async (sql, parameters, executor) => {
        assert.equal(executor, connection);

        statements.push(sql);

        assert.equal(parameters[0], 1);
        assert.equal(parameters[1], 'CORRELATION_PENDING');

        return { affectedRows: 1 };
    },
});

const result = await repository.processBatch({
    limit: 5,

    async applyEvent() {
        throw new Error('Payment correlation pending.');
    },
});

assert.equal(result.handled, 1);
assert.equal(result.processed, 0);
assert.equal(result.failed, 1);

assert.ok(statements.some(sql =>
    sql.startsWith('ROLLBACK TO SAVEPOINT'),
));

console.log('FAILED_EVENT_ISOLATION_VERIFIED=true');

const calls = [];

const inbox = {
    ready: true,

    async run() {
        calls.push('inbox');
        return { processed: 1 };
    },
};

const reconciliation = {
    async run() {
        calls.push('reconciliation');
        return { processed: 1 };
    },
};

const disabled = createPaymentOperations({
    inbox,
    reconciliation,
});

assert.equal((await disabled.run()).skipped, true);
assert.equal(calls.length, 0);

const operations = createPaymentOperations({
    inbox,
    reconciliation,
    enabled: true,
});

await operations.run();

assert.deepEqual(calls, [
    'inbox',
    'reconciliation',
]);

const controller = new AbortController();
controller.abort();

assert.equal(
    (await operations.run({
        signal: controller.signal,
    })).skipped,
    true,
);

operations.stopAccepting();

assert.equal((await operations.run()).skipped, true);

assert.equal(
    composePaymentOperations().ready,
    false,
);

console.log('DISABLED_EXECUTION_VERIFIED=true');
console.log('OPERATION_ORDER_VERIFIED=true');
console.log('ABORT_HANDLING_VERIFIED=true');
console.log('SHUTDOWN_GUARD_VERIFIED=true');
console.log('ACTIVATION_GUARD_VERIFIED=true');
console.log('OFFLINE_PAYMENT_OPERATIONS_VERIFIED=true');