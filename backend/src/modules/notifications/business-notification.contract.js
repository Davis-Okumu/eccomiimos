import assert from 'node:assert/strict';

import {
    BUSINESS_NOTIFICATION_EVENTS,
    BUSINESS_NOTIFICATION_REGISTRY,
    buildBusinessNotification,
    getAppointmentNotificationEvent,
    getOnlinePaymentNotificationEvent,
    requireNotificationTransaction,
} from './business-notification.policy.js';

import {
    createBusinessNotificationPublisher,
} from './business-notification.publisher.js';

const subjectPublicId =
    '10000000-0000-4000-8000-000000000001';

const input = {
    eventName: BUSINESS_NOTIFICATION_EVENTS.INVOICE_ISSUED,
    clientId: '42',
    subjectPublicId,
};

const connection = {
    execute() {
        throw new Error('Offline test must never execute SQL.');
    },
    commit() {
        throw new Error('Offline test must never commit.');
    },
    rollback() {
        throw new Error('Offline test must never rollback.');
    },
};

const first = buildBusinessNotification(input);
const repeated = buildBusinessNotification(input);

assert.equal(first.publicId, repeated.publicId);
assert.equal(first.eventKey, repeated.eventKey);

assert.notEqual(first.publicId, buildBusinessNotification({
    ...input,
    clientId: '43',
}).publicId);

assert.notEqual(first.publicId, buildBusinessNotification({
    ...input,
    occurrence: '2',
}).publicId);

assert.notEqual(first.publicId, buildBusinessNotification({
    ...input,
    eventName: BUSINESS_NOTIFICATION_EVENTS.PAYMENT_RECORDED,
}).publicId);

assert.throws(() => buildBusinessNotification({
    ...input,
    clientId: null,
}));

assert.throws(() => buildBusinessNotification({
    ...input,
    clientId: '0',
}));

assert.throws(() => buildBusinessNotification({
    ...input,
    eventName: '__proto__',
}));

assert.throws(() => buildBusinessNotification({
    ...input,
    subjectPublicId: 'invalid',
}));

assert.throws(() => buildBusinessNotification({
    ...input,
    occurrence: 'invalid/occurrence',
}));

assert.throws(() => requireNotificationTransaction(undefined));

assert.throws(() => requireNotificationTransaction({
    execute() {},
}));

assert.equal(requireNotificationTransaction(connection), connection);

for (const eventName of Object.values(BUSINESS_NOTIFICATION_EVENTS)) {
    const notification = buildBusinessNotification({
        ...input,
        eventName,
    });

    assert.equal(notification.owner.actorType, 'client');
    assert.ok(notification.title.length > 0);
    assert.ok(notification.body.length > 0);
    assert.ok(notification.targetPath.startsWith('/account'));
}

assert.equal(
    Object.keys(BUSINESS_NOTIFICATION_REGISTRY).length,
    Object.values(BUSINESS_NOTIFICATION_EVENTS).length,
);

assert.equal(
    getAppointmentNotificationEvent('confirmed'),
    BUSINESS_NOTIFICATION_EVENTS.APPOINTMENT_CONFIRMED,
);

assert.throws(() => getAppointmentNotificationEvent('pending'));

assert.equal(
    getOnlinePaymentNotificationEvent('sandbox'),
    BUSINESS_NOTIFICATION_EVENTS.SANDBOX_PAYMENT_VERIFIED,
);

assert.equal(
    getOnlinePaymentNotificationEvent('production'),
    BUSINESS_NOTIFICATION_EVENTS.ONLINE_PAYMENT_VERIFIED,
);

assert.throws(() => getOnlinePaymentNotificationEvent('unknown'));

const sandbox = buildBusinessNotification({
    ...input,
    eventName: getOnlinePaymentNotificationEvent('sandbox'),
});

assert.match(sandbox.body, /test-mode/);

let preference = null;
let insertCalls = 0;
const stored = new Map();

const publisher = createBusinessNotificationPublisher({
    async findPreference(query, executor) {
        assert.equal(executor, connection);
        assert.equal(query.channel, 'in_app');
        assert.equal(query.owner.actorId, '42');

        return preference;
    },

    async persistNotification(notification, executor) {
        assert.equal(executor, connection);
        insertCalls++;

        if (!stored.has(notification.publicId)) {
            stored.set(notification.publicId, notification);
        }

        return {
            status: 'available',
            publicId: notification.publicId,
        };
    },
});

await assert.rejects(publisher.publish(input));

assert.equal(insertCalls, 0);

const published = await publisher.publish(input, connection);

assert.equal(published.status, 'available');
assert.equal(stored.size, 1);

const replayed = await publisher.publish(input, connection);

assert.equal(replayed.publicId, published.publicId);
assert.equal(stored.size, 1);

preference = {
    notificationType: 'invoice',
    channel: 'in_app',
    enabled: false,
};

const previousCalls = insertCalls;

const suppressed = await publisher.publish({
    ...input,
    occurrence: '2',
}, connection);

assert.equal(suppressed.status, 'suppressed');
assert.equal(suppressed.publicId, null);
assert.equal(insertCalls, previousCalls);

preference = {
    notificationType: 'invoice',
    channel: 'email',
    enabled: true,
};

await assert.rejects(publisher.publish(input, connection));

const failingPublisher = createBusinessNotificationPublisher({
    async findPreference() {
        return null;
    },

    async persistNotification() {
        throw new Error('Simulated persistence failure.');
    },
});

await assert.rejects(
    failingPublisher.publish(input, connection),
    /Simulated persistence failure/,
);

assert.throws(() => createBusinessNotificationPublisher({
    findPreference() {},
}));

console.log('CONTROLLED_EVENT_REGISTRY_VERIFIED=true');
console.log('DETERMINISTIC_NOTIFICATION_ID_VERIFIED=true');
console.log('CROSS_CUSTOMER_IDENTITY_ISOLATION_VERIFIED=true');
console.log('OCCURRENCE_ISOLATION_VERIFIED=true');
console.log('INVALID_RECIPIENTS_REJECTED=true');
console.log('TRANSACTION_REQUIRED=true');
console.log('TRANSACTION_EXECUTOR_FORWARDED=true');
console.log('PREFERENCE_SUPPRESSION_VERIFIED=true');
console.log('EXTERNAL_CHANNELS_EXCLUDED=true');
console.log('SANDBOX_NOTIFICATION_LABEL_VERIFIED=true');
console.log('DUPLICATE_REPLAY_CONTRACT_VERIFIED=true');
console.log('PERSISTENCE_FAILURE_PROPAGATED=true');
console.log('OFFLINE_BUSINESS_NOTIFICATION_CONTRACTS_VERIFIED=true');