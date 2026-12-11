import assert from 'node:assert/strict';

import {
    BUSINESS_NOTIFICATION_EVENTS as EVENT,
    buildBusinessNotification,
} from './business-notification.policy.js';

import {
    resolveBusinessCommunicationCandidates,
} from './business-communication.mapping.js';

import {
    inspectBusinessCommunicationConfig,
} from './business-communication.config.js';

const subjectPublicId =
    '10000000-0000-4000-8000-000000000001';

const refund = buildBusinessNotification({
    eventName: EVENT.SANDBOX_REFUND_COMPLETED,
    clientId: '42',
    subjectPublicId,
});

assert.match(refund.body, /test-mode/);
assert.match(refund.body, /does not represent a real transfer/);

assert.deepEqual(
    resolveBusinessCommunicationCandidates(
        EVENT.SANDBOX_REFUND_COMPLETED,
    ),
    [],
);

assert.deepEqual(
    resolveBusinessCommunicationCandidates(
        EVENT.SANDBOX_PAYMENT_VERIFIED,
    ),
    [],
);

const invoice =
    resolveBusinessCommunicationCandidates(
        EVENT.INVOICE_ISSUED,
    );

assert.equal(invoice.length, 1);
assert.equal(invoice[0].channel, 'email');
assert.equal(invoice[0].templateCode, 'invoice_available');
assert.equal(invoice[0].notificationType, 'invoice');

const appointment =
    resolveBusinessCommunicationCandidates(
        EVENT.APPOINTMENT_CONFIRMED,
    );

assert.equal(appointment.length, 2);

assert.deepEqual(
    appointment.map(item => item.channel).sort(),
    ['email', 'sms'],
);

for (const eventName of Object.values(EVENT)) {
    for (
        const candidate of
        resolveBusinessCommunicationCandidates(eventName)
    ) {
        assert.equal(candidate.recipientType, 'client');
        assert.equal(candidate.purpose, 'transactional');
        assert.equal(candidate.domainAuthorizationRequired, true);
        assert.equal(candidate.deliveryAuthorized, false);
        assert.equal(candidate.queueAllowed, false);
    }
}

assert.deepEqual(
    resolveBusinessCommunicationCandidates(
        EVENT.PROPERTY_SALE_COMPLETED,
    ),
    [],
);

assert.throws(() =>
    resolveBusinessCommunicationCandidates('__proto__'),
);

const config = {
    email: {
        enabled: false,
        provider: 'resend',
        fromAddress: null,
        resend: { apiKey: null },
    },

    sms: {
        enabled: false,
        provider: 'africas-talking',
        africasTalking: {
            environment: 'sandbox',
            username: null,
            apiKey: null,
        },
    },
};

const disabled = inspectBusinessCommunicationConfig(config);

assert.equal(disabled.externalDeliveryAvailable, false);
assert.equal(disabled.email.reason, 'CHANNEL_DISABLED');
assert.equal(disabled.sms.reason, 'CHANNEL_DISABLED');

const missing = inspectBusinessCommunicationConfig({
    ...config,
    email: {
        ...config.email,
        enabled: true,
    },
});

assert.equal(missing.email.configurationValid, false);
assert.ok(
    missing.email.missingSettings.includes('RESEND_API_KEY'),
);

const testKey = 'UNUSED_OFFLINE_TEST_SECRET';

const configured = inspectBusinessCommunicationConfig({
    email: {
        enabled: true,
        provider: 'resend',
        fromAddress: 'test@example.invalid',
        resend: {
            apiKey: testKey,
        },
    },

    sms: {
        enabled: true,
        provider: 'africas-talking',
        africasTalking: {
            environment: 'sandbox',
            username: 'sandbox',
            apiKey: testKey,
        },
    },
});

assert.equal(configured.email.configured, true);
assert.equal(configured.sms.configured, true);

assert.equal(configured.email.available, false);
assert.equal(configured.sms.available, false);

assert.equal(
    configured.email.reason,
    'DELIVERY_AUTHORIZATION_LOCKED',
);

assert.equal(
    configured.sms.reason,
    'DELIVERY_AUTHORIZATION_LOCKED',
);

assert.equal(
    JSON.stringify(configured).includes(testKey),
    false,
);

assert.throws(() =>
    inspectBusinessCommunicationConfig({
        email: { enabled: 'false' },
        sms: { enabled: false },
    }),
);

console.log('SANDBOX_REFUND_CLASSIFICATION_VERIFIED=true');
console.log('SANDBOX_EXTERNAL_DELIVERY_EXCLUDED=true');
console.log('TRUSTED_TEMPLATE_MAPPING_VERIFIED=true');
console.log('CHANNEL_RESTRICTIONS_VERIFIED=true');
console.log('DOMAIN_AUTHORIZATION_REMAINS_REQUIRED=true');
console.log('UNSUPPORTED_EVENTS_EXCLUDED=true');
console.log('DYNAMIC_PROVIDER_CONFIGURATION_VERIFIED=true');
console.log('MISSING_CREDENTIALS_DETECTED=true');
console.log('SECRET_FREE_READINESS_VERIFIED=true');
console.log('DELIVERY_ACTIVATION_LOCK_PRESERVED=true');
console.log('OFFLINE_COMMUNICATION_CONTRACTS_VERIFIED=true');