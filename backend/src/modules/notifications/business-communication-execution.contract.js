import assert from 'node:assert/strict';

import {
    BUSINESS_NOTIFICATION_REGISTRY,
} from './business-notification.policy.js';

import {
    createBusinessDraftPublicId,
    resolveBusinessDraftVariables,
} from './business-communication-draft.policy.js';

import {
    normalizeExecutionLimit,
    assertEventMessageAssociation,
    createBusinessDispatchFingerprint,
    assertProtectedBusinessMessage,
    executeCommittedBusinessDispatch,
} from './business-communication-execution.policy.js';

const eventPublicId =
    '11111111-1111-4111-8111-111111111111';

const subjectPublicId =
    '22222222-2222-4222-8222-222222222222';

const channel = 'email';

const messagePublicId =
    createBusinessDraftPublicId(
        eventPublicId,
        channel,
    );

assert.equal(
    assertEventMessageAssociation({
        eventPublicId,
        messagePublicId,
        channel,
    }),
    true,
);

assert.throws(() =>
    assertEventMessageAssociation({
        eventPublicId,
        messagePublicId,
        channel: 'sms',
    }),
);

console.log('DETERMINISTIC_EVENT_MESSAGE_BINDING_VERIFIED=true');

const event = {
    eventName: Object.keys(
        BUSINESS_NOTIFICATION_REGISTRY,
    )[0],

    subjectPublicId,
};

const template = {
    subjectTemplate: 'Business update',
    bodyTemplate: 'Reference: {{reference}}',
};

const variables = resolveBusinessDraftVariables(
    event,
    template,
    { reference: 'INV-OFFLINE-001' },
);

assert.equal(
    variables.reference,
    'INV-OFFLINE-001',
);

assert.throws(() =>
    resolveBusinessDraftVariables(
        event,
        template,
    ),
);

assert.throws(() =>
    resolveBusinessDraftVariables(
        event,
        template,
        {
            reference: 'INV-OFFLINE-001',
            arbitrary: 'not-authorized',
        },
    ),
);

const appointmentVariables =
    resolveBusinessDraftVariables(
        event,
        {
            subjectTemplate: null,
            bodyTemplate:
                'Appointment: {{appointment_date}}',
        },
        {
            appointment_date: '2027-01-10 09:00 UTC',
        },
    );

assert.equal(
    appointmentVariables.appointment_date,
    '2027-01-10 09:00 UTC',
);

console.log('AUTHORITATIVE_TEMPLATE_VARIABLES_VERIFIED=true');
console.log('ARBITRARY_TEMPLATE_VARIABLES_REJECTED=true');

const scheduledAt = new Date(
    Date.now() - 1000,
).toISOString();

const expiresAt = new Date(
    Date.now() + 60000,
).toISOString();

const authorization = {
    status: 'authorized',

    template: {
        internalId: '15',
    },

    input: {
        publicId: messagePublicId,
        clientId: '20',
        channel: 'email',
        recipient: 'offline@example.com',
        scheduledAt,
        expiresAt,
    },
};

const metadata = {
    publicId: messagePublicId,
    clientId: '20',
    administratorId: null,
    templateId: '15',
    channel: 'email',
    messageType: 'transactional',
    scheduledAt,
    expiresAt,
};

const rendered = {
    subject: 'Offline test',
    text: 'Offline message',
};

const envelope = {
    recipient: 'offline@example.com',
    ...rendered,
};

assert.equal(
    assertProtectedBusinessMessage({
        authorization,
        metadata,
        envelope,
        rendered,
    }),
    true,
);

for (const invalid of [
    { ...metadata, clientId: '21' },
    { ...metadata, templateId: '16' },
    { ...metadata, channel: 'sms' },
    { ...metadata, messageType: 'marketing' },
    { ...metadata, administratorId: '1' },
]) {
    assert.throws(() =>
        assertProtectedBusinessMessage({
            authorization,
            metadata: invalid,
            envelope,
            rendered,
        }),
    );
}

assert.throws(() =>
    assertProtectedBusinessMessage({
        authorization,
        metadata,
        rendered,

        envelope: {
            ...envelope,
            recipient: 'different@example.com',
        },
    }),
);

console.log('CROSS_CUSTOMER_MESSAGE_REJECTED=true');
console.log('TEMPLATE_ASSOCIATION_VERIFIED=true');
console.log('RECIPIENT_CHANGE_REJECTED=true');

const binding = {
    channel: 'email',
    name: 'resend',
    accountKey: 'offline-account',
};

const message = {
    publicId: messagePublicId,
    channel: 'email',
    messageType: 'transactional',
    ...envelope,
};

const fingerprint = createBusinessDispatchFingerprint({
    secret: 'ab'.repeat(64),
    binding,
    message,
});

assert.match(fingerprint, /^[a-f0-9]{64}$/);

assert.notEqual(
    fingerprint,
    createBusinessDispatchFingerprint({
        secret: 'ab'.repeat(64),
        binding,

        message: {
            ...message,
            text: 'different-message',
        },
    }),
);

console.log('KEYED_REQUEST_FINGERPRINT_VERIFIED=true');

assert.equal(normalizeExecutionLimit(25), 25);
assert.throws(() => normalizeExecutionLimit(0));
assert.throws(() => normalizeExecutionLimit(101));

console.log('BOUNDED_EXECUTION_VERIFIED=true');

const calls = [];

const context = {
    identity: {
        dispatchPublicId:
            '33333333-3333-4333-8333-333333333333',

        providerName: 'resend',
        providerAccountKey: 'offline-account',
        channel: 'email',
    },
};

const result = {
    ...context.identity,

    outcome: {
        status: 'accepted',
        providerMessageId: 'offline-message-id',
        retrySafe: false,
    },
};

const dependencies = {
    async prepare() {
        calls.push('committed');
        return context;
    },

    async send() {
        calls.push('provider');
        return result;
    },

    async persist() {
        calls.push('persist');
        return { status: 'accepted' };
    },

    async uncertain() {
        calls.push('uncertain');
    },
};

const success =
    await executeCommittedBusinessDispatch(
        dependencies,
    );

assert.equal(success.status, 'accepted');

assert.deepEqual(
    calls,
    ['committed', 'provider', 'persist'],
);

console.log('COMMIT_BEFORE_PROVIDER_VERIFIED=true');
console.log('PROVIDER_OUTCOME_PERSISTENCE_ORDER_VERIFIED=true');

calls.length = 0;

await assert.rejects(
    executeCommittedBusinessDispatch({
        ...dependencies,

        async prepare() {
            throw new Error('Offline transaction failure.');
        },
    }),
);

assert.equal(calls.length, 0);

console.log('FAILED_TRANSACTION_PREVENTS_PROVIDER_REQUEST=true');

calls.length = 0;

const ambiguous =
    await executeCommittedBusinessDispatch({
        ...dependencies,

        async send() {
            calls.push('provider');

            throw new Error(
                'Offline ambiguous provider response.',
            );
        },
    });

assert.equal(ambiguous.status, 'uncertain');
assert.equal(ambiguous.retryAllowed, false);

assert.deepEqual(
    calls,
    ['committed', 'provider', 'uncertain'],
);

console.log('AMBIGUOUS_PROVIDER_OUTCOME_QUARANTINED=true');
console.log('AUTOMATIC_DUPLICATE_SEND_BLOCKED=true');

calls.length = 0;

const mismatch =
    await executeCommittedBusinessDispatch({
        ...dependencies,

        async send() {
            calls.push('provider');

            return {
                ...result,
                providerAccountKey: 'wrong-account',
            };
        },
    });

assert.equal(mismatch.status, 'uncertain');

assert.equal(calls.includes('persist'), false);

console.log('PROVIDER_ACCOUNT_MISMATCH_REJECTED=true');

calls.length = 0;

const recover =
    await executeCommittedBusinessDispatch({
        ...dependencies,

        async persist() {
            throw new Error('Offline persistence failure.');
        },

        async uncertain() {
            throw new Error('Offline recovery failure.');
        },
    });

assert.equal(
    recover.status,
    'uncertain_recovery_required',
);

assert.equal(recover.retryAllowed, false);

console.log('PERSISTENCE_FAILURE_RECOVERY_VERIFIED=true');

console.log('OFFLINE_BUSINESS_EXECUTION_CONTRACTS_VERIFIED=true');