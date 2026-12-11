import assert from 'node:assert/strict';

import {
    resolveCommunicationProviderOptions,
    assertIndependentFingerprintSecret,
    createProviderAccountScope,
} from './communications-runtime.policy.js';

import {
    createCommunicationRuntimeApplication,
} from './communications-runtime.composition.js';

const offlineSecret = 'ab'.repeat(64);

const environment = {
    COMMUNICATION_EMAIL_ACCOUNT_KEY: 'email-account-test',
    COMMUNICATION_SMS_ACCOUNT_KEY: 'sms-account-test',
};

const disabled = {
    email: { enabled: false },
    sms: { enabled: false },
};

const email = {
    enabled: true,
    provider: 'resend',
    fromName: 'Example',
    fromAddress: 'notifications@example.com',
    resend: {
        apiKey: 'offline-test-email-credential',
    },
};

const sms = {
    enabled: true,
    provider: 'africastalking',
    africasTalking: {
        environment: 'sandbox',
        username: 'offline-test',
        apiKey: 'offline-test-sms-credential',
        senderId: 'TEST',
    },
};

const configured = {
    email,
    sms,
    communications: {
        requestTimeoutMs: 15000,
    },
    security: {
        encryptionKey: 'separate-offline-encryption-key',
    },
};

assert.deepEqual(
    resolveCommunicationProviderOptions({
        configuration: disabled,
        environment: {},
    }),
    {
        email: null,
        sms: null,
    },
);

console.log('DISABLED_PROVIDER_DEFAULT_VERIFIED=true');

const options = resolveCommunicationProviderOptions({
    configuration: configured,
    environment,
});

assert.equal(
    options.email.from,
    'Example <notifications@example.com>',
);

assert.equal(options.email.timeoutMs, 15000);
assert.equal(options.email.accountKey, 'email-account-test');
assert.equal(options.sms.accountKey, 'sms-account-test');
assert.equal(options.sms.sandbox, true);

console.log('DYNAMIC_PROVIDER_CONFIGURATION_VERIFIED=true');

const production = resolveCommunicationProviderOptions({
    configuration: {
        ...configured,

        sms: {
            ...sms,

            africasTalking: {
                ...sms.africasTalking,
                environment: 'production',
            },
        },
    },

    environment,
});

assert.equal(production.sms.sandbox, false);

console.log('SMS_ENVIRONMENT_SELECTION_VERIFIED=true');

for (const invalid of [
    {
        ...configured,
        email: { ...email, provider: 'unknown' },
    },
    {
        ...configured,
        email: {
            ...email,
            resend: { apiKey: '' },
        },
    },
    {
        ...configured,
        email: {
            ...email,
            fromName: 'Invalid\r\nHeader',
        },
    },
    {
        ...configured,
        communications: { requestTimeoutMs: 10 },
    },
    {
        ...configured,
        sms: {
            ...sms,
            africasTalking: {
                ...sms.africasTalking,
                environment: 'unknown',
            },
        },
    },
]) {
    assert.throws(() =>
        resolveCommunicationProviderOptions({
            configuration: invalid,
            environment,
        }),
    );
}

assert.throws(() =>
    resolveCommunicationProviderOptions({
        configuration: configured,
        environment: {},
    }),
);

console.log('INVALID_PROVIDER_CONFIGURATION_REJECTED=true');

assert.equal(
    assertIndependentFingerprintSecret(
        offlineSecret,
        'independent',
    ),
    offlineSecret,
);

assert.throws(() =>
    assertIndependentFingerprintSecret(
        offlineSecret,
        offlineSecret,
    ),
);

assert.throws(() =>
    assertIndependentFingerprintSecret(
        'invalid',
        'independent',
    ),
);

console.log('DEDICATED_FINGERPRINT_KEY_VERIFIED=true');

const identity = {
    channel: 'sms',
    provider: 'africastalking',
    accountKey: 'test-account',
    environment: 'sandbox',
};

assert.equal(
    createProviderAccountScope(identity),
    createProviderAccountScope(identity),
);

assert.notEqual(
    createProviderAccountScope(identity),
    createProviderAccountScope({
        ...identity,
        environment: 'production',
    }),
);

assert.notEqual(
    createProviderAccountScope(identity),
    createProviderAccountScope({
        ...identity,
        accountKey: 'different-account',
    }),
);

console.log('PROVIDER_ACCOUNT_SCOPE_VERIFIED=true');

const calls = {
    providerConstruction: 0,
    batchConstruction: 0,
    fingerprintConstruction: 0,
    fingerprintVerification: 0,
    batchExecution: 0,
    providerResolution: 0,
    stopped: 0,
};

const dependencies = {
    createProviderDirectory(providerOptions) {
        calls.providerConstruction++;

        assert.ok(
            Object.hasOwn(providerOptions, 'email'),
        );

        return {
            inspect() {
                return [];
            },

            resolve() {
                calls.providerResolution++;
                throw new Error('Unexpected provider operation.');
            },
        };
    },

    createPersistentFingerprint({ secret }) {
        calls.fingerprintConstruction++;

        assert.equal(secret, offlineSecret);

        return {
            async verifyConfiguredKey() {
                calls.fingerprintVerification++;
                throw new Error('Unexpected database operation.');
            },
        };
    },

    createBatchApplication({ resolveSecret }) {
        calls.batchConstruction++;

        assert.equal(resolveSecret(), offlineSecret);

        return {
            async runBatch() {
                calls.batchExecution++;
                throw new Error('Unexpected batch execution.');
            },

            stopAccepting() {
                calls.stopped++;
            },
        };
    },

    readFingerprintSecret() {
        return offlineSecret;
    },
};

const application = createCommunicationRuntimeApplication({
    configuration: configured,
    environment,
    ...dependencies,
});

assert.equal(calls.providerConstruction, 1);
assert.equal(calls.batchConstruction, 1);
assert.equal(calls.fingerprintConstruction, 1);

const readiness = application.getReadiness();
const state = application.getState();

assert.equal(readiness.providers.email.configured, true);
assert.equal(readiness.providers.sms.configured, true);
assert.equal(readiness.externalDeliveryEnabled, false);

assert.equal(state.persistentFingerprintConnected, true);
assert.equal(state.businessBatchConnected, true);

const serialized = JSON.stringify({
    readiness,
    state,
});

for (const secret of [
    options.email.apiKey,
    options.sms.apiKey,
    offlineSecret,
]) {
    assert.equal(serialized.includes(secret), false);
}

console.log('CENTRAL_RUNTIME_COMPOSITION_VERIFIED=true');
console.log('READINESS_SECRET_ISOLATION_VERIFIED=true');

await assert.rejects(application.runDraftBatch());
await assert.rejects(application.runDeliveryPass());

assert.equal(calls.fingerprintVerification, 0);
assert.equal(calls.batchExecution, 0);
assert.equal(calls.providerResolution, 0);

await application.stopAccepting();
assert.equal(calls.stopped, 1);

console.log('EXECUTION_LOCK_VERIFIED=true');
console.log('SHUTDOWN_DELEGATION_VERIFIED=true');

const inactiveApplication =
    createCommunicationRuntimeApplication({
        configuration: disabled,

        environment: {},

        ...dependencies,

        readFingerprintSecret() {
            throw new Error(
                'Disabled runtime must not request a secret.',
            );
        },
    });

assert.equal(
    inactiveApplication.getState().configured,
    false,
);

assert.equal(
    inactiveApplication.getState().businessBatchConnected,
    false,
);

console.log('DISABLED_RUNTIME_FINGERPRINT_ISOLATION_VERIFIED=true');
console.log('OFFLINE_COMMUNICATION_RUNTIME_CONTRACTS_VERIFIED=true');