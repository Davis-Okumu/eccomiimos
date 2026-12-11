import assert from 'node:assert/strict';

import {
    createBusinessDraftPublicId,
    resolveBusinessDraftVariables,
    normalizeBusinessDraftSchedule,
} from './business-communication-draft.policy.js';

import {
    createBusinessDraftMaterializer,
} from './business-communication-draft.service.js';

import {
    createTrustedBusinessDraftApplication,
} from './business-communication-draft.composition.js';

import {
    assertCommunicationPublicId,
} from '../../communications/communications.policy.js';

const eventId =
    'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const subjectId =
    '11111111-2222-4333-8444-555555555555';

const emailId =
    createBusinessDraftPublicId(eventId, 'email');

const smsId =
    createBusinessDraftPublicId(eventId, 'sms');

assert.equal(
    emailId,
    createBusinessDraftPublicId(eventId, 'email'),
);

assert.notEqual(emailId, smsId);

assertCommunicationPublicId(emailId);
assertCommunicationPublicId(smsId);

assert.throws(
    () => createBusinessDraftPublicId(eventId, 'in_app'),
);

assert.throws(
    () => createBusinessDraftPublicId('invalid', 'email'),
);

console.log('DETERMINISTIC_DRAFT_IDENTITIES_VERIFIED=true');

const event = Object.freeze({
    publicId: eventId,
    clientId: '27',
    eventName: 'invoice.issued',
    subjectPublicId: subjectId,
    candidates: Object.freeze([
        Object.freeze({
            templateCode: 'invoice_available',
            channel: 'email',
            purpose: 'transactional',
            recipientType: 'client',
        }),
    ]),
});

const template = Object.freeze({
    active: true,
    locale: 'en',

    subjectTemplate:
        '{{notification_title}}',

    bodyTemplate:
        '{{notification_body}} {{target_path}}',
});

const variables = resolveBusinessDraftVariables(
    event,
    template,
);

assert.equal(
    variables.notification_title,
    'New invoice available',
);

assert.equal(
    variables.target_path,
    '/account/invoices',
);

assert.throws(
    () => resolveBusinessDraftVariables(
        event,
        {
            ...template,
            bodyTemplate: '{{unknown_variable}}',
        },
    ),
    /variable unavailable/,
);

assert.throws(
    () => resolveBusinessDraftVariables(
        event,
        {
            ...template,
            bodyTemplate: '{{invalid.expression}}',
        },
    ),
    /Unsupported communication template expression/,
);

console.log('CONTROLLED_TEMPLATE_VARIABLES_VERIFIED=true');
console.log('UNSUPPORTED_TEMPLATE_VARIABLES_BLOCKED=true');

const schedule = Object.freeze({
    scheduledAt: new Date(
        Date.now() - 60000,
    ).toISOString(),

    expiresAt: new Date(
        Date.now() + 3600000,
    ).toISOString(),
});

normalizeBusinessDraftSchedule(schedule);

assert.throws(
    () => normalizeBusinessDraftSchedule({
        scheduledAt: new Date(
            Date.now() - 7200000,
        ).toISOString(),
        expiresAt: new Date(
            Date.now() - 3600000,
        ).toISOString(),
    }),
);

console.log('IMMUTABLE_EVENT_SCHEDULE_VERIFIED=true');

const connection = {
    async execute() {
        throw new Error('Unexpected database execution.');
    },
    async commit() {
        throw new Error('Unexpected commit.');
    },
    async rollback() {
        throw new Error('Unexpected rollback.');
    },
};

const records = new Map();

let eligible = true;
let domainVerified = true;
let accountVerified = true;
let eventAvailable = true;
let draftCalls = 0;

const expectedRecipient = 'customer@example.invalid';

const service = createBusinessDraftMaterializer({
    async findEvent(id, executor) {
        assert.equal(executor, connection);
        assert.equal(id, eventId);

        return eventAvailable ? event : null;
    },

    async findRecipient(input, executor) {
        assert.equal(executor, connection);
        assert.equal(input.owner.ownerId, '27');

        return {
            owner: input.owner,
            channel: 'email',
            recipient: expectedRecipient,
            verified: accountVerified,
        };
    },

    async verifyDomain(input, executor) {
        assert.equal(executor, connection);
        assert.equal(input.clientId, '27');
        assert.equal(input.subjectPublicId, subjectId);

        return domainVerified;
    },

    async inspectEligibility(input, executor) {
        assert.equal(executor, connection);
        assert.equal(input.recipient, expectedRecipient);
        assert.equal(input.purpose, 'transactional');

        return { eligible };
    },

    async findSchedule(id, executor) {
        assert.equal(executor, connection);
        assert.equal(id, eventId);

        return schedule;
    },

    async resolveTemplate(input, executor) {
        assert.equal(executor, connection);
        assert.equal(input.code, 'invoice_available');

        return template;
    },

    async createDraft(input, executor) {
        assert.equal(executor, connection);
        assert.equal(input.publicId, emailId);
        assert.equal(input.messageType, 'transactional');
        assert.equal(input.recipient, expectedRecipient);

        draftCalls++;

        const existing = records.get(input.publicId);

        if (existing) {
            assert.deepEqual(input, existing);
        } else {
            records.set(input.publicId, input);
        }

        return {
            created: !existing,
            message: {
                publicId: input.publicId,
                status: 'draft',
            },
        };
    },
});

const first = await service.materialize(
    eventId,
    'email',
    connection,
);

assert.equal(first.status, 'draft');
assert.equal(first.created, true);
assert.equal(first.messagePublicId, emailId);
assert.equal(first.deliveryAllowed, false);
assert.equal(first.queueAllowed, false);
assert.equal(records.size, 1);

assert.equal(
    JSON.stringify(first).includes(expectedRecipient),
    false,
);

const duplicate = await service.materialize(
    eventId,
    'email',
    connection,
);

assert.equal(duplicate.created, false);
assert.equal(duplicate.messagePublicId, emailId);
assert.equal(records.size, 1);

console.log('PROTECTED_DRAFT_DEPENDENCY_CONNECTED=true');
console.log('DUPLICATE_DRAFT_IDENTITY_VERIFIED=true');
console.log('PRIVATE_RECIPIENT_NOT_RETURNED=true');

eligible = false;

assert.equal(
    (
        await service.materialize(
            eventId,
            'email',
            connection,
        )
    ).reason,
    'RECIPIENT_NOT_ELIGIBLE',
);

eligible = true;
domainVerified = false;

assert.equal(
    (
        await service.materialize(
            eventId,
            'email',
            connection,
        )
    ).reason,
    'BUSINESS_STATE_UNAVAILABLE',
);

domainVerified = true;
accountVerified = false;

assert.equal(
    (
        await service.materialize(
            eventId,
            'email',
            connection,
        )
    ).reason,
    'VERIFIED_RECIPIENT_UNAVAILABLE',
);

accountVerified = true;

assert.equal(
    (
        await service.materialize(
            eventId,
            'sms',
            connection,
        )
    ).reason,
    'CHANNEL_NOT_REGISTERED',
);

eventAvailable = false;

assert.equal(
    (
        await service.materialize(
            eventId,
            'email',
            connection,
        )
    ).reason,
    'EVENT_UNAVAILABLE_OR_EXPIRED',
);

assert.equal(draftCalls, 2);

await assert.rejects(
    () => createTrustedBusinessDraftApplication(),
    /fingerprint key required/,
);

await assert.rejects(
    () => service.materialize(
        eventId,
        'email',
        {},
    ),
    /transactional notification executor/,
);

console.log('INELIGIBLE_RECIPIENT_BLOCKED=true');
console.log('UNOWNED_BUSINESS_STATE_BLOCKED=true');
console.log('UNVERIFIED_RECIPIENT_BLOCKED=true');
console.log('UNSUPPORTED_CHANNEL_BLOCKED=true');
console.log('EXPIRED_EVENT_BLOCKED=true');
console.log('CALLER_TRANSACTION_PRESERVED=true');
console.log('MISSING_SECURITY_KEY_REJECTED=true');
console.log('EXTERNAL_DELIVERY_REMAINS_DISABLED=true');
console.log('OFFLINE_PROTECTED_DRAFT_CONTRACTS_VERIFIED=true');