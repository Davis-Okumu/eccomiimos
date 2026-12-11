import assert from 'node:assert/strict';

import {
    normalizeCommunicationBatchOptions,
    listFreshBusinessCommunicationIds,
} from './business-communication-batch.repository.js';

import {
    createBusinessCommunicationBatchProcessor,
} from './business-communication-batch.service.js';

import {
    createBusinessCommunicationBatchApplication,
    BUSINESS_COMMUNICATION_RUNTIME_ACTIVATION,
} from './business-communication-batch.composition.js';

const ids = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
];

for (const limit of [
    0, -1, 26, 1000, 1.5, '10',
]) {
    assert.throws(
        () => normalizeCommunicationBatchOptions({ limit }),
    );
}

assert.throws(
    () => normalizeCommunicationBatchOptions({
        cursor: 'invalid',
    }),
);

console.log('BOUNDED_BATCH_OPTIONS_VERIFIED=true');

const queryCalls = [];

const mockConnection = {
    async execute(sql, parameters) {
        queryCalls.push({ sql, parameters });

        return [
            ids.slice(1).map(publicId => ({ publicId })),
        ];
    },

    async commit() {
        throw new Error('Unexpected direct commit.');
    },

    async rollback() {
        throw new Error('Unexpected direct rollback.');
    },
};

const page = await listFreshBusinessCommunicationIds(
    {
        limit: 2,
        cursor: ids[0],
    },
    mockConnection,
);

assert.deepEqual(page, ids.slice(1));

assert.deepEqual(
    queryCalls[0].parameters,
    [ids[0], 2],
);

assert.match(
    queryCalls[0].sql,
    /expires_at > UTC_TIMESTAMP/,
);

assert.match(
    queryCalls[0].sql,
    /public_id > \?/,
);

console.log('KEYSET_PAGINATION_VERIFIED=true');
console.log('EXPIRED_EVENT_EXCLUSION_VERIFIED=true');

let transactions = 0;
let rollbacks = 0;
let materializationCalls = 0;

const stored = new Set();

async function fakeTransaction(operation) {
    transactions++;

    try {
        return await operation(mockConnection);
    } catch (error) {
        rollbacks++;

        throw error;
    }
}

const processor =
    createBusinessCommunicationBatchProcessor({
        withTransaction: fakeTransaction,

        async listEvents(options, connection) {
            assert.equal(connection, mockConnection);

            return ids.filter(
                id =>
                    options.cursor === null ||
                    id > options.cursor,
            ).slice(0, options.limit);
        },

        async materialize(eventId, channel, connection) {
            assert.equal(connection, mockConnection);

            materializationCalls++;

            if (channel === 'sms') {
                return {
                    status: 'blocked',
                    reason: 'CHANNEL_NOT_REGISTERED',
                    queueAllowed: false,
                    deliveryAllowed: false,
                };
            }

            if (eventId === ids[1]) {
                throw new Error('Synthetic processing failure.');
            }

            const key = `${eventId}:${channel}`;
            const created = !stored.has(key);

            stored.add(key);

            return {
                status: 'draft',
                created,
                queueAllowed: false,
                deliveryAllowed: false,
            };
        },
    });

const first = await processor.runBatch({
    limit: 2,
});

assert.equal(first.eventsProcessed, 2);
assert.equal(first.draftsCreated, 1);
assert.equal(first.failedChannels, 1);
assert.equal(first.nextCursor, ids[1]);
assert.equal(first.complete, false);
assert.equal(transactions, 5);
assert.equal(rollbacks, 1);

const second = await processor.runBatch({
    cursor: first.nextCursor,
    limit: 2,
});

assert.equal(second.eventsProcessed, 1);
assert.equal(second.draftsCreated, 1);
assert.equal(second.complete, true);
assert.equal(second.nextCursor, null);

console.log('EVENT_FAILURE_ISOLATION_VERIFIED=true');
console.log('INDEPENDENT_CHANNEL_TRANSACTIONS_VERIFIED=true');
console.log('CONTINUATION_CURSOR_VERIFIED=true');

const replay = await processor.runBatch();

assert.equal(replay.draftsCreated, 0);
assert.equal(replay.existingDrafts, 2);
assert.equal(replay.failedChannels, 1);
assert.equal(stored.size, 2);

console.log('DUPLICATE_SAFE_BATCH_REPLAY_VERIFIED=true');

const controller = new AbortController();
controller.abort();

const beforeAbort = materializationCalls;

const aborted = await processor.runBatch({
    signal: controller.signal,
});

assert.equal(aborted.aborted, true);
assert.equal(aborted.eventsProcessed, 0);
assert.equal(materializationCalls, beforeAbort);

console.log('ABORTED_BATCH_SKIPPED=true');

let releaseScan;

const waiting =
    createBusinessCommunicationBatchProcessor({
        withTransaction: fakeTransaction,

        async listEvents() {
            return new Promise(resolve => {
                releaseScan = resolve;
            });
        },

        async materialize() {
            throw new Error('Unexpected materialization.');
        },
    });

const active = waiting.runBatch();

assert.equal(waiting.getState().running, true);

await assert.rejects(
    () => waiting.runBatch(),
    /already running/,
);

waiting.stopAccepting();

releaseScan([ids[0]]);

const stopped = await active;

assert.equal(stopped.aborted, true);
assert.equal(stopped.eventsProcessed, 0);

await assert.rejects(
    () => waiting.runBatch(),
    /stopping/,
);

console.log('OVERLAPPING_BATCH_REJECTED=true');
console.log('GRACEFUL_STOP_VERIFIED=true');

const unsafe =
    createBusinessCommunicationBatchProcessor({
        withTransaction: fakeTransaction,

        async listEvents() {
            return [ids[0]];
        },

        async materialize() {
            return {
                status: 'draft',
                created: true,
                queueAllowed: true,
                deliveryAllowed: true,
            };
        },
    });

const rollbackBefore = rollbacks;

const rejected = await unsafe.runBatch();

assert.equal(rejected.failedChannels, 2);
assert.equal(rejected.draftsCreated, 0);
assert.equal(rollbacks - rollbackBefore, 2);

console.log('UNAUTHORIZED_DELIVERY_TRANSACTION_REJECTED=true');

let secretResolutions = 0;

const application =
    createBusinessCommunicationBatchApplication({
        async resolveSecret() {
            secretResolutions++;

            throw new Error(
                'Disabled application must not load security credentials.',
            );
        },
    });

await assert.rejects(
    () => application.runBatch(),
    /activation is locked/,
);

assert.equal(secretResolutions, 0);
assert.equal(application.getState().initialized, false);

assert.equal(
    BUSINESS_COMMUNICATION_RUNTIME_ACTIVATION.schedulerReady,
    false,
);

assert.equal(
    BUSINESS_COMMUNICATION_RUNTIME_ACTIVATION.externalQueueReady,
    false,
);

console.log('DISABLED_RUNTIME_PERFORMS_NO_INITIALIZATION=true');
console.log('PROVIDER_EXECUTION_REMAINS_DISABLED=true');
console.log('OFFLINE_COMMUNICATION_BATCH_CONTRACTS_VERIFIED=true');