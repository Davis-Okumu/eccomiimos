import assert from 'node:assert/strict';

import {
    classifyBusinessDeliveryRecovery,
} from '../modules/notifications/business-communication-recovery.policy.js';

import {
    readCommunicationBackgroundConfig,
    runCommunicationBackgroundCycle,
    summarizeCommunicationOperation,
} from './communications-background.policy.js';

import {
    createCommunicationBackgroundLifecycle,
} from './communications-background.lifecycle.js';

const now = new Date('2027-01-10T10:00:00.000Z');

const job = {
    status: 'leased',
    attempt_count: 0,
    lease_version: '5',
    dispatch_started_at: null,
    message_status: 'pending',
    expires_at: '2027-01-10T11:00:00.000Z',
};

assert.equal(
    classifyBusinessDeliveryRecovery({
        job,
        dispatch: null,
        now,
    }),
    'release_undispatched',
);

assert.equal(
    classifyBusinessDeliveryRecovery({
        job: {
            ...job,
            expires_at: '2027-01-10T09:00:00.000Z',
        },
        dispatch: null,
        now,
    }),
    'expired_undispatched',
);

console.log('UNDISPATCHED_LEASE_RECOVERY_VERIFIED=true');

const started = {
    ...job,
    status: 'dispatching',
    attempt_count: 1,
    message_status: 'processing',
    dispatch_started_at: '2027-01-10T09:59:00.000Z',
};

const dispatch = {
    status: 'dispatching',
    attempt_number: 1,
    lease_version: '5',
    dispatch_started_at: started.dispatch_started_at,
    provider_message_id: null,
    provider_responded_at: null,
    resolved_at: null,
};

assert.equal(
    classifyBusinessDeliveryRecovery({
        job: started,
        dispatch,
        now,
    }),
    'quarantine_uncertain',
);

assert.equal(
    classifyBusinessDeliveryRecovery({
        job: started,
        dispatch: {
            ...dispatch,
            lease_version: '4',
        },
        now,
    }),
    'review_required',
);

assert.equal(
    classifyBusinessDeliveryRecovery({
        job: started,
        dispatch: null,
        now,
    }),
    'review_required',
);

assert.equal(
    classifyBusinessDeliveryRecovery({
        job,
        dispatch,
        now,
    }),
    'review_required',
);

assert.equal(
    classifyBusinessDeliveryRecovery({
        job: started,
        dispatch: {
            ...dispatch,
            provider_message_id: 'offline-id',
        },
        now,
    }),
    'review_required',
);

console.log('DISPATCHED_LEASE_QUARANTINE_VERIFIED=true');
console.log('INCONSISTENT_RECOVERY_BLOCKED=true');
console.log('AUTOMATIC_UNCERTAIN_RETRY_BLOCKED=true');

const defaults =
    readCommunicationBackgroundConfig({});

assert.equal(defaults.enabled, false);
assert.equal(defaults.intervalMs, 30000);
assert.equal(defaults.queueLimit, 25);

const configured =
    readCommunicationBackgroundConfig({
        COMMUNICATION_BACKGROUND_ENABLED: 'true',
        COMMUNICATION_BACKGROUND_INTERVAL_SECONDS: '60',
        COMMUNICATION_RECOVERY_BATCH_SIZE: '20',
        COMMUNICATION_QUEUE_BATCH_SIZE: '30',
        COMMUNICATION_DELIVERY_BATCH_SIZE: '5',
    });

assert.equal(configured.enabled, true);
assert.equal(configured.intervalMs, 60000);
assert.equal(configured.recoveryLimit, 20);
assert.equal(configured.queueLimit, 30);
assert.equal(configured.deliveryLimit, 5);

for (const invalid of [
    { COMMUNICATION_BACKGROUND_ENABLED: 'yes' },
    { COMMUNICATION_BACKGROUND_INTERVAL_SECONDS: '1' },
    { COMMUNICATION_QUEUE_BATCH_SIZE: '0' },
    { COMMUNICATION_RECOVERY_BATCH_SIZE: '101' },
    { COMMUNICATION_DELIVERY_BATCH_SIZE: '1.5' },
]) {
    assert.throws(() =>
        readCommunicationBackgroundConfig(invalid),
    );
}

console.log('DYNAMIC_BACKGROUND_CONFIGURATION_VERIFIED=true');
console.log('INVALID_BACKGROUND_SETTINGS_REJECTED=true');

const events = [];
const calls = [];

const runtime = {
    async runRecoveryPass(input) {
        calls.push('recovery');

        assert.equal(input.limit, 25);

        return { released: 1 };
    },

    async runQueuePass(input) {
        calls.push('queue');

        assert.equal(input.limit, 25);

        return { queued: 2 };
    },

    async runDeliveryPass(input) {
        calls.push('delivery');

        assert.equal(input.limit, 10);

        return { accepted: 2 };
    },
};

await runCommunicationBackgroundCycle({
    runtime,
    options: defaults,
    emit: event => events.push(event),
});

assert.deepEqual(
    calls,
    ['recovery', 'queue', 'delivery'],
);

assert.equal(events.length, 3);

console.log('RECOVERY_BEFORE_QUEUE_AND_DELIVERY_VERIFIED=true');

calls.length = 0;

const deferred =
    await runCommunicationBackgroundCycle({
        runtime: {
            ...runtime,

            async runRecoveryPass() {
                calls.push('recovery');
                return { failed: 1 };
            },
        },
        options: defaults,
    });

assert.equal(deferred.deferred, true);
assert.deepEqual(calls, ['recovery']);

console.log('RECOVERY_FAILURE_PREVENTS_NEW_DISPATCH_VERIFIED=true');

const controller = new AbortController();
controller.abort();

calls.length = 0;

const skipped =
    await runCommunicationBackgroundCycle({
        runtime,
        options: defaults,
        signal: controller.signal,
    });

assert.equal(skipped.skipped, true);
assert.deepEqual(calls, []);

console.log('CANCELLATION_BEFORE_EXECUTION_VERIFIED=true');

const sanitized =
    summarizeCommunicationOperation(
        'delivery',
        {
            accepted: 1,
            recipient: 'private@example.com',
            credential: 'private-credential',
            payload: 'private-message',
        },
    );

const output = JSON.stringify(sanitized);

assert.equal(output.includes('private'), false);
assert.equal(sanitized.accepted, 1);

console.log('OPERATIONAL_SECRET_ISOLATION_VERIFIED=true');

let constructions = 0;

const disabled =
    createCommunicationBackgroundLifecycle({
        environment: {},

        async createRuntime() {
            constructions++;

            throw new Error(
                'Disabled runtime must not initialize.',
            );
        },
    });

assert.equal(disabled.start().phase, 'disabled');
assert.equal(constructions, 0);
assert.equal(await disabled.stop(), true);
assert.equal(disabled.getState().drained, true);

console.log('DISABLED_RUNTIME_ISOLATION_VERIFIED=true');

const locked =
    createCommunicationBackgroundLifecycle({
        environment: {
            COMMUNICATION_BACKGROUND_ENABLED: 'true',
        },
        async createRuntime() {
            constructions++;
        },
    });

assert.throws(() => locked.start());
assert.equal(constructions, 0);

console.log('ENVIRONMENT_CANNOT_BYPASS_ACTIVATION_LOCK_VERIFIED=true');

let completeCycle;

const cycleReached = new Promise(resolve => {
    completeCycle = resolve;
});

let mockStops = 0;

const activeMock =
    createCommunicationBackgroundLifecycle({
        environment: {
            COMMUNICATION_BACKGROUND_ENABLED: 'true',
        },

        assertReady() {
            // Offline dependency injection only.
        },

        async createRuntime() {
            return {
                async runRecoveryPass() {
                    return { released: 0 };
                },

                async runQueuePass() {
                    return { queued: 0 };
                },

                async runDeliveryPass() {
                    completeCycle();

                    return { accepted: 0 };
                },

                async stopAccepting() {
                    mockStops++;
                },
            };
        },
    });

assert.equal(activeMock.start().phase, 'running');

await cycleReached;

const firstStop = activeMock.stop();
const secondStop = activeMock.stop();

assert.equal(firstStop, secondStop);
assert.equal(await firstStop, true);

assert.equal(mockStops, 1);
assert.equal(activeMock.getState().phase, 'stopped');
assert.equal(activeMock.getState().drained, true);

console.log('GRACEFUL_BACKGROUND_SHUTDOWN_VERIFIED=true');
console.log('CONCURRENT_SHUTDOWN_PROTECTION_VERIFIED=true');
console.log('OFFLINE_COMMUNICATION_LIFECYCLE_CONTRACTS_VERIFIED=true');