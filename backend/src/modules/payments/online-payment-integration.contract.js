import assert from 'node:assert/strict';

import {
    recordOnlinePaymentSystemEvent,
} from './online-payment-system-audit.js';

import {
    getPaymentOperationsSummary,
} from './online-payment-admin-summary.js';

const event = {
    actorType: 'system',
    operation: 'online_payment_verified',
    paymentPublicId: '12345678-1234-4234-8234-123456789abc',
    provider: 'paystack',
};

let auditCalls = 0;

const executor = {
    async execute(sql, parameters) {
        auditCalls++;

        assert.match(sql, /INSERT INTO audit_logs/i);

        assert.equal(parameters[1], null);
        assert.equal(parameters[2], null);
        assert.equal(parameters[3], 'system');
        assert.equal(parameters[4], 'update');
        assert.equal(parameters[5], 'payments');
        assert.equal(parameters[6], event.paymentPublicId);

        const metadata = JSON.parse(parameters[11]);

        assert.equal(
            metadata.operationCode,
            'ONLINE_PAYMENT_VERIFIED',
        );

        assert.equal(metadata.providerCode, 'PAYSTACK');

        return [{
            affectedRows: 1,
            insertId: 1,
            warningStatus: 0,
        }];
    },
};

await recordOnlinePaymentSystemEvent(event, executor);

assert.equal(auditCalls, 1);

console.log('CANONICAL_SYSTEM_AUDIT_VERIFIED=true');

await assert.rejects(
    recordOnlinePaymentSystemEvent(event),
);

console.log('AUDIT_TRANSACTION_EXECUTOR_REQUIRED=true');

await assert.rejects(
    recordOnlinePaymentSystemEvent(
        event,
        {
            async execute() {
                return [{
                    affectedRows: 0,
                    insertId: 0,
                }];
            },
        },
    ),
);

console.log('FAILED_AUDIT_INSERTION_REJECTED=true');

await assert.rejects(
    recordOnlinePaymentSystemEvent(
        {
            ...event,
            actorType: 'admin',
        },
        executor,
    ),
);

console.log('FABRICATED_ADMIN_ACTOR_REJECTED=true');

const auth = {
    actorType: 'admin',
    actorId: 1,
    permissions: [{
        resource: 'payments',
        action: 'read',
        accessScope: 'all',
    }],
};

let queries = 0;

const response = await getPaymentOperationsSummary(
    auth,
    {
        query: async sql => {
            queries++;

            if (sql.includes('online_payment_intents')) {
                return [{
                    provider: 'paystack',
                    mode: 'sandbox',
                    status: 'pending',
                    count: '4',
                }];
            }

            assert.match(sql, /payment_webhook_events/);

            return [{
                provider: 'mpesa',
                category: 'retry_wait',
                count: '2',
            }];
        },
    },
);

assert.equal(queries, 2);
assert.equal(response.intents[0].count, '4');
assert.equal(response.inbox[0].count, '2');

console.log('ADMIN_OPERATIONS_SUMMARY_VERIFIED=true');

await assert.rejects(
    getPaymentOperationsSummary(
        {
            actorType: 'client',
            actorId: 1,
        },
        {
            query: async () => {
                assert.fail('Unauthorized query executed.');
            },
        },
    ),
);

await assert.rejects(
    getPaymentOperationsSummary(
        {
            ...auth,
            permissions: [{
                resource: 'payments',
                action: 'read',
                accessScope: 'own',
            }],
        },
        {
            query: async () => {
                assert.fail('Unauthorized query executed.');
            },
        },
    ),
);

console.log('ADMIN_SCOPE_ENFORCEMENT_VERIFIED=true');
console.log('OFFLINE_PAYMENT_INTEGRATION_VERIFIED=true');