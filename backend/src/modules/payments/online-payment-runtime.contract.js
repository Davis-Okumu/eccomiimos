import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
    authenticatePaystackWebhook,
} from './providers/paystack-webhook.signature.js';

import {
    createOnlinePaymentConfig,
} from './online-payment.config.js';

import {
    getPaymentOperationsApplication,
} from './online-payment-operational.application.js';

import {
    createPaymentWebhookMiddleware,
    createPaymentWebhookRegistration,
} from './online-payment-webhook.routes.js';

import {
    createPaymentLifecycle,
} from './online-payment.lifecycle.js';

const body = Buffer.from(
    '{"event":"charge.success","data":{"reference":"offline-test"}}',
);

const apiKey = 'sk_test_offline_contract';
const signingSecret = 'whsec_offline_contract';
const previousSecret = 'whsec_previous_contract';
const timestamp = 1760270400;

const legacy = createHmac(
    'sha512',
    apiKey,
).update(body).digest('hex');

assert.equal(
    authenticatePaystackWebhook({
        rawBody: body,
        signature: legacy,
        secretKey: apiKey,
    }),
    true,
);

console.log('LEGACY_PAYSTACK_SIGNATURE_VERIFIED=true');

function signatureFor(secret, time = timestamp) {
    return createHmac(
        'sha512',
        secret,
    )
        .update(`${time}.`)
        .update(body)
        .digest('hex');
}

const modern = {
    signingHeader:
        `t=${timestamp},v1=whk_test:${signatureFor(signingSecret)}`,
};

const modernInput = {
    rawBody: body,
    signature: modern,
    secretKey: apiKey,
    signingSecrets: [signingSecret],
    now: timestamp,
};

assert.equal(
    authenticatePaystackWebhook(modernInput),
    true,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        rawBody: Buffer.from('{}'),
    }),
    false,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        now: timestamp + 301,
    }),
    false,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        now: timestamp - 301,
    }),
    false,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        signature: legacy,
    }),
    false,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        signingSecrets: [],
    }),
    false,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        signature: {
            signingHeader:
                `t=${timestamp},t=${timestamp},v1=whk_test:${signatureFor(signingSecret)}`,
        },
    }),
    false,
);

assert.equal(
    authenticatePaystackWebhook({
        ...modernInput,
        signingSecrets: [
            signalingSecretForTest(),
            previousSecret,
        ],
        signature: {
            signingHeader:
                `t=${timestamp},v1=whk_old:${signatureFor(previousSecret)}`,
        },
    }),
    true,
);

function signalingSecretForTest() {
    return signingSecret;
}

console.log('MODERN_PAYSTACK_SIGNATURE_VERIFIED=true');
console.log('PAYSTACK_REPLAY_WINDOW_VERIFIED=true');
console.log('PAYSTACK_BODY_INTEGRITY_VERIFIED=true');
console.log('PAYSTACK_SIGNATURE_DOWNGRADE_BLOCKED=true');
console.log('PAYSTACK_SECRET_ROTATION_VERIFIED=true');

const cardEnvironment = {
    PAYMENTS_ENABLED: 'true',
    PAYMENTS_MODE: 'sandbox',
    MPESA_ENABLED: 'false',
    CARD_PAYMENTS_ENABLED: 'true',
    CARD_PAYMENT_PROVIDER: 'paystack',
    PAYSTACK_SECRET_KEY: apiKey,
    PAYSTACK_CALLBACK_URL:
        'https://example.com/account/payments',
    PAYSTACK_WEBHOOK_SIGNING_SECRET:
        signingSecret,
    PAYSTACK_WEBHOOK_PREVIOUS_SIGNING_SECRET:
        previousSecret,
};

const configured = createOnlinePaymentConfig(
    cardEnvironment,
);

assert.deepEqual(
    configured.card.webhookSigningSecrets,
    [signingSecret, previousSecret],
);

assert.throws(() => createOnlinePaymentConfig({
    ...cardEnvironment,
    PAYSTACK_WEBHOOK_SIGNING_SECRET: '',
}));

assert.throws(() => createOnlinePaymentConfig({
    ...cardEnvironment,
    PAYSTACK_WEBHOOK_SIGNING_SECRET: 'invalid',
}));

console.log('DYNAMIC_WEBHOOK_CONFIGURATION_VERIFIED=true');

function mockRequest({
    path = '/paystack',
    method = 'POST',
    rawBody = body,
    headers = {},
} = {}) {
    return {
        path,
        method,
        body: rawBody,
        get(name) {
            return {
                'content-type': 'application/json',
                ...headers,
            }[name.toLowerCase()];
        },
    };
}

function mockResponse() {
    return {
        locals: {},
        statusCode: null,

        status(value) {
            this.statusCode = value;
            return this;
        },

        json(value) {
            this.payload = value;
            return this;
        },

        set() {
            return this;
        },
    };
}

let nextCalls = 0;
let webhookCalls = 0;

const disabled = createPaymentWebhookMiddleware({
    resolveOperations: () => ({
        ready: false,
        webhook: null,
    }),
});

const disabledResponse = mockResponse();

await disabled(
    mockRequest(),
    disabledResponse,
    () => nextCalls++,
);

assert.equal(disabledResponse.statusCode, 503);
assert.equal(nextCalls, 0);

const active = createPaymentWebhookMiddleware({
    resolveOperations: () => ({
        ready: true,

        webhook: {
            async receivePaystack(input) {
                webhookCalls++;

                assert.equal(input.rawBody, body);

                assert.deepEqual(
                    input.signature,
                    modern,
                );

                return { accepted: true };
            },

            async receiveMpesa(input) {
                webhookCalls++;

                assert.equal(input.rawBody, body);

                return { accepted: true };
            },
        },
    }),
});

const acceptedResponse = mockResponse();

await active(
    mockRequest({
        headers: {
            'paystack-signature':
                modern.signingHeader,
            'x-paystack-signature': legacy,
        },
    }),
    acceptedResponse,
    () => nextCalls++,
);

assert.equal(nextCalls, 1);
assert.equal(webhookCalls, 1);

assert.equal(
    acceptedResponse.locals.paymentWebhookAccepted,
    true,
);

await active(
    mockRequest({
        path: '/mpesa',
    }),
    mockResponse(),
    () => nextCalls++,
);

assert.equal(webhookCalls, 2);

const invalidMethod = mockResponse();

await active(
    mockRequest({
        method: 'GET',
    }),
    invalidMethod,
    () => nextCalls++,
);

assert.equal(invalidMethod.statusCode, 405);

const invalidBody = mockResponse();

await active(
    mockRequest({
        rawBody: {},
    }),
    invalidBody,
    () => nextCalls++,
);

assert.equal(invalidBody.statusCode, 400);

const rejected = createPaymentWebhookMiddleware({
    resolveOperations: () => ({
        ready: true,

        webhook: {
            async receivePaystack() {
                throw new Error(
                    'Invalid webhook authentication.',
                );
            },
        },
    }),
});

const rejectedResponse = mockResponse();

await rejected(
    mockRequest(),
    rejectedResponse,
    () => assert.fail(
        'Rejected webhook reached success handler.',
    ),
);

assert.equal(rejectedResponse.statusCode, 401);

const registration =
    createPaymentWebhookRegistration();

assert.equal(registration.name, 'payments');

assert.equal(
    typeof registration.verifyProvider,
    'function',
);

assert.equal(
    typeof registration.router,
    'function',
);

console.log('DISABLED_WEBHOOK_REJECTED=true');
console.log('RAW_WEBHOOK_BODY_FORWARDED=true');
console.log('WEBHOOK_SIGNATURE_PRECEDENCE_VERIFIED=true');
console.log('WEBHOOK_AUTHENTICATION_FAILURE_VERIFIED=true');
console.log('WEBHOOK_REGISTRATION_VERIFIED=true');

let disabledTimers = 0;

const disabledWorker = createPaymentLifecycle({
    application: {
        ready: false,
    },

    intervalSeconds: 10,

    setTimer() {
        disabledTimers++;
    },
});

assert.equal(disabledWorker.start(), false);
assert.equal(disabledTimers, 0);

await disabledWorker.stop();

let callback = null;
let runCount = 0;
let stopCount = 0;
let activeSignal;
let release;

const waiting = new Promise(resolve => {
    release = resolve;
});

const worker = createPaymentLifecycle({
    intervalSeconds: 10,

    application: {
        ready: true,

        operations: {
            ready: true,

            async run({ signal }) {
                runCount++;
                activeSignal = signal;
                await waiting;
            },

            stopAccepting() {
                stopCount++;
            },
        },
    },

    setTimer(handler) {
        callback = handler;
        return 1;
    },

    cancelTimer() {
        callback = null;
    },
});

assert.equal(worker.start(), true);
assert.equal(worker.start(), false);

assert.equal(typeof callback, 'function');

const invoke = callback;
invoke();

await Promise.resolve();

assert.equal(runCount, 1);

const shutdown = worker.stop();

assert.equal(activeSignal.aborted, true);

release();

const stopped = await shutdown;

assert.equal(stopped.drained, true);
assert.equal(stopCount, 1);
assert.equal(worker.getState().running, false);
assert.equal(worker.getState().scheduled, false);
assert.equal(worker.start(), false);

const actualApplication =
    getPaymentOperationsApplication();

assert.equal(actualApplication.ready, false);

console.log('DISABLED_WORKER_NO_TIMER_VERIFIED=true');
console.log('WORKER_DUPLICATE_START_BLOCKED=true');
console.log('WORKER_ABORT_PROPAGATION_VERIFIED=true');
console.log('WORKER_DRAIN_VERIFIED=true');
console.log('ACTUAL_PAYMENT_ACTIVATION_LOCK_VERIFIED=true');
console.log('OFFLINE_PAYMENT_RUNTIME_CONTRACTS_VERIFIED=true');