import assert from 'node:assert/strict';

import {
    BUSINESS_NOTIFICATION_EVENTS as EVENT,
    buildBusinessNotification,
} from './business-notification.policy.js';

import {
    resolveBusinessCommunicationCandidates,
} from './business-communication.mapping.js';

import {
    persistBusinessCommunicationEvent,
    findFreshBusinessCommunicationEvent,
} from './business-communication-event.repository.js';

import {
    createDurableBusinessCommunicationService,
} from './business-communication-event.service.js';

import {
    getBusinessCommunicationCapabilities,
} from './business-communication-runtime.js';

import {
    assertTrustedMessageClassification,
} from '../../communications/purposes/purpose.policy.js';

const subjectPublicId =
    'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const input = Object.freeze({
    eventName: EVENT.INVOICE_ISSUED,
    clientId: '27',
    subjectPublicId,
    occurrence: '1',
});

function createConnection() {
    const records = new Map();
    const calls = [];

    let expired = false;

    return {
        records,
        calls,

        expireEvents() {
            expired = true;
        },

        async execute(sql, parameters) {
            calls.push({ sql, parameters });

            if (
                sql.includes(
                    'INSERT INTO business_communication_events',
                )
            ) {
                const [
                    publicId,
                    clientId,
                    eventName,
                    subject,
                    occurrence,
                    eventKey,
                ] = parameters;

                if (!records.has(publicId)) {
                    records.set(publicId, {
                        publicId,
                        clientId,
                        eventName,
                        subjectPublicId: subject,
                        occurrence,
                        eventKey,
                    });
                }

                return [{ affectedRows: 1 }];
            }

            if (
                sql.includes(
                    'FROM business_communication_events',
                )
            ) {
                if (
                    expired &&
                    sql.includes(
                        'expires_at > UTC_TIMESTAMP(6)',
                    )
                ) {
                    return [[]];
                }

                const row = records.get(parameters[0]);

                return [
                    row ? [{ ...row }] : [],
                ];
            }

            throw new Error(
                'Unexpected offline SQL operation.',
            );
        },

        async commit() {
            throw new Error(
                'Repository must not commit caller transaction.',
            );
        },

        async rollback() {
            throw new Error(
                'Repository must not roll back caller transaction.',
            );
        },
    };
}

const connection = createConnection();

const identity = buildBusinessNotification(input);

const first = await persistBusinessCommunicationEvent(
    input,
    connection,
);

assert.equal(first.status, 'recorded');
assert.equal(first.publicId, identity.publicId);
assert.equal(first.deliveryAuthorized, false);
assert.equal(connection.records.size, 1);

const duplicate =
    await persistBusinessCommunicationEvent(
        input,
        connection,
    );

assert.equal(duplicate.publicId, first.publicId);
assert.equal(connection.records.size, 1);

const nextOccurrence =
    await persistBusinessCommunicationEvent(
        {
            ...input,
            occurrence: '2',
        },
        connection,
    );

assert.notEqual(
    nextOccurrence.publicId,
    first.publicId,
);

assert.equal(connection.records.size, 2);

console.log('DETERMINISTIC_EVENT_PUBLICATION_VERIFIED=true');
console.log('DUPLICATE_PUBLICATION_PROTECTION_VERIFIED=true');
console.log('DISTINCT_OCCURRENCE_IDENTITY_VERIFIED=true');

const excluded = [
    EVENT.SANDBOX_PAYMENT_VERIFIED,
    EVENT.SANDBOX_REFUND_COMPLETED,
    EVENT.PAYMENT_RECORDED,
    EVENT.REFUND_COMPLETED,
    EVENT.PROPERTY_SALE_COMPLETED,
];

const originalCalls = connection.calls.length;

for (const eventName of excluded) {
    const outcome =
        await persistBusinessCommunicationEvent(
            {
                ...input,
                eventName,
            },
            connection,
        );

    assert.equal(outcome.status, 'excluded');
    assert.equal(outcome.publicId, null);
}

assert.equal(
    connection.calls.length,
    originalCalls,
);

console.log('SANDBOX_AND_UNMAPPED_EVENTS_EXCLUDED=true');

const persisted =
    await findFreshBusinessCommunicationEvent(
        identity.publicId,
        connection,
    );

assert.equal(persisted.clientId, '27');
assert.equal(persisted.candidates.length, 1);
assert.equal(
    persisted.candidates[0].templateCode,
    'invoice_available',
);

const classification =
    assertTrustedMessageClassification({
        templateCode: 'invoice_available',
        channel: 'email',
        messageType: 'transactional',
        clientId: '27',
        administratorId: null,
    });

assert.equal(classification.purpose, 'transactional');

assert.throws(
    () => assertTrustedMessageClassification({
        templateCode: 'invoice_available',
        channel: 'email',
        messageType: 'invoice_available',
        clientId: '27',
        administratorId: null,
    }),
);

console.log('CANONICAL_TRANSACTIONAL_PURPOSE_VERIFIED=true');

let inspectionCount = 0;

const application =
    createDurableBusinessCommunicationService({
        preflight: {
            async inspect(candidate, executor) {
                inspectionCount++;

                assert.equal(executor, connection);
                assert.equal(candidate.clientId, '27');
                assert.equal(
                    candidate.subjectPublicId,
                    subjectPublicId,
                );

                assert.ok(
                    resolveBusinessCommunicationCandidates(
                        EVENT.INVOICE_ISSUED,
                    ).some(
                        item =>
                            item.templateCode ===
                                candidate.templateCode &&
                            item.channel === candidate.channel,
                    ),
                );

                return {
                    stateVerified: true,
                    eligibilityInspected: true,
                    recipientChecksPassed: false,
                    deliveryAllowed: false,
                    queueAllowed: false,
                    reason: 'DELIVERY_ACTIVATION_LOCKED',
                };
            },
        },
    });

const inspected = await application.inspectEvent(
    first.publicId,
    connection,
);

assert.equal(inspected.found, true);
assert.equal(inspected.durableEventVerified, true);
assert.equal(inspected.deliveryAllowed, false);
assert.equal(inspected.queueAllowed, false);
assert.equal(inspectionCount, 1);

console.log('PERSISTED_EVENT_PREFLIGHT_CONNECTED=true');
console.log('CALLER_TRANSACTION_PRESERVED=true');

const corrupted = connection.records.get(first.publicId);
const originalKey = corrupted.eventKey;

corrupted.eventKey = 'invalid-event-key';

await assert.rejects(
    () => findFreshBusinessCommunicationEvent(
        first.publicId,
        connection,
    ),
    /identity conflict/,
);

corrupted.eventKey = originalKey;

console.log('CONFLICTING_EVENT_EVIDENCE_REJECTED=true');

const unsafeApplication =
    createDurableBusinessCommunicationService({
        preflight: {
            async inspect() {
                return {
                    deliveryAllowed: true,
                    queueAllowed: true,
                };
            },
        },
    });

await assert.rejects(
    () => unsafeApplication.inspectEvent(
        first.publicId,
        connection,
    ),
    /Unexpected external delivery authorization/,
);

console.log('UNEXPECTED_DELIVERY_AUTHORIZATION_REJECTED=true');

connection.expireEvents();

const expired = await application.inspectEvent(
    first.publicId,
    connection,
);

assert.equal(expired.found, false);
assert.equal(expired.deliveryAllowed, false);
assert.equal(inspectionCount, 1);

console.log('EXPIRED_EVENT_PROCESSING_BLOCKED=true');

await assert.rejects(
    () => persistBusinessCommunicationEvent(
        input,
        {},
    ),
    /transactional notification executor/,
);

console.log('TRANSACTION_REQUIREMENT_VERIFIED=true');

const capabilities =
    getBusinessCommunicationCapabilities();

assert.equal(
    capabilities.liveDeliveryAuthorized,
    false,
);

assert.equal(
    capabilities.queueMutationAuthorized,
    false,
);

assert.equal(
    capabilities.backgroundProcessingAuthorized,
    false,
);

console.log('LIVE_DELIVERY_REMAINS_LOCKED=true');
console.log('OFFLINE_DURABLE_COMMUNICATION_CONTRACTS_VERIFIED=true');