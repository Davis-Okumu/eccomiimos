import assert from 'node:assert/strict';

import {
    listBusinessCommunicationDomains,
    normalizeBusinessCommunicationCandidate,
} from './business-communication-domain.repository.js';

import {
    createBusinessCommunicationPreflight,
    getBusinessCommunicationPreflightCapabilities,
} from './business-communication-preflight.service.js';

import {
    createTrustedBusinessDeliveryPreflight,
} from './business-communication-delivery.composition.js';

import {
    resolveTrustedCommunicationPurpose,
} from '../../communications/purposes/purpose.registry.js';

import {
    resolveTrustedPreferenceMapping,
} from '../../communications/preferences/preference.mapping.js';

const publicId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const candidate = Object.freeze({
    templateCode: 'invoice_available',
    channel: 'email',
    clientId: 27,
    subjectPublicId: publicId,
});

function createConnection({
    account = true,
    domain = true,
} = {}) {
    const calls = [];

    return {
        calls,

        async execute(sql, parameters) {
            calls.push({
                sql,
                parameters,
            });

            if (sql.includes('FROM clients')) {
                return [
                    account
                        ? [{
                            id: 27,
                            email: 'example@example.invalid',
                            phone: '+254700000000',
                        }]
                        : [],
                ];
            }

            return [
                domain
                    ? [{ publicId }]
                    : [],
            ];
        },

        async commit() {
            throw new Error('Unexpected transaction commit.');
        },

        async rollback() {
            throw new Error('Unexpected transaction rollback.');
        },
    };
}

const definitions = listBusinessCommunicationDomains();

assert.equal(definitions.length, 6);

let mappingCount = 0;

for (const definition of definitions) {
    for (const channel of definition.channels) {
        const purpose = resolveTrustedCommunicationPurpose({
            templateCode: definition.templateCode,
            channel,
        });

        assert.equal(purpose.purpose, 'transactional');
        assert.equal(purpose.recipientType, 'client');

        const mapping = resolveTrustedPreferenceMapping({
            templateCode: definition.templateCode,
            channel,
        });

        assert.equal(mapping.mapped, true);
        assert.equal(mapping.recipientType, 'client');

        mappingCount++;
    }
}

assert.equal(mappingCount, 7);

console.log('CANONICAL_TEMPLATE_MAPPINGS_VERIFIED=7');

const rejectedCandidates = [
    { ...candidate, clientId: 0 },
    { ...candidate, clientId: -1 },
    { ...candidate, clientId: 1.5 },
    { ...candidate, clientId: true },
    { ...candidate, clientId: '9007199254740993' },
    { ...candidate, subjectPublicId: 'invalid' },
    { ...candidate, templateCode: 'newsletter_campaign' },
    { ...candidate, templateCode: 'password_reset' },
    { ...candidate, templateCode: 'sandbox_payment_received' },
    { ...candidate, templateCode: '__proto__' },
    { ...candidate, channel: 'sms' },
    { ...candidate, recipient: 'untrusted@example.invalid' },
    { ...candidate, deliveryAllowed: true },
    { ...candidate, purposeAuthorized: true },
];

for (const input of rejectedCandidates) {
    assert.throws(
        () => normalizeBusinessCommunicationCandidate(input),
    );
}

console.log(
    `INVALID_CANDIDATES_REJECTED=${rejectedCandidates.length}`,
);

let eligibilityCalls = 0;
let expectedConnection;

const service = createBusinessCommunicationPreflight({
    async inspectEligibility(input, connection) {
        eligibilityCalls++;

        assert.equal(connection, expectedConnection);
        assert.equal(input.clientId, 27);
        assert.equal(input.administratorId, null);
        assert.equal(input.messageType, input.templateCode);

        assert.equal(
            input.recipient,
            input.channel === 'email'
                ? 'example@example.invalid'
                : '+254700000000',
        );

        return {
            eligible: false,
            deliveryAllowed: false,
        };
    },
});

for (const definition of definitions) {
    for (const channel of definition.channels) {
        const connection = createConnection();
        expectedConnection = connection;

        const input = {
            ...candidate,
            templateCode: definition.templateCode,
            channel,
        };

        const outcome = await service.inspect(
            input,
            connection,
        );

        assert.equal(outcome.stateVerified, true);
        assert.equal(outcome.eligibilityInspected, true);
        assert.equal(outcome.deliveryAllowed, false);
        assert.equal(outcome.queueAllowed, false);
        assert.equal(outcome.durableEventVerified, false);

        assert.equal(connection.calls.length, 2);

        const domainCall = connection.calls[1];

        if (definition.templateCode === 'document_available') {
            assert.deepEqual(
                domainCall.parameters,
                [27, publicId, 27],
            );

            assert.match(
                domainCall.sql,
                /g\.revoked_at IS NULL/,
            );
        } else {
            assert.deepEqual(
                domainCall.parameters,
                [publicId, 27],
            );
        }

        if (definition.templateCode === 'payment_received') {
            assert.match(
                domainCall.sql,
                /provider_environment = 'production'/,
            );

            assert.match(
                domainCall.sql,
                /settled_at IS NOT NULL/,
            );

            assert.match(
                domainCall.sql,
                /p\.status = 'completed'/,
            );
        }

        const serialized = JSON.stringify(outcome);

        assert.equal(serialized.includes('@example.invalid'), false);
        assert.equal(serialized.includes('+254700000000'), false);
    }
}

assert.equal(eligibilityCalls, 7);

console.log('BUSINESS_DOMAIN_PREFLIGHTS_VERIFIED=7');
console.log('PRODUCTION_PAYMENT_RESTRICTION_VERIFIED=true');
console.log('DOCUMENT_GRANT_RESTRICTION_VERIFIED=true');
console.log('PRIVATE_RECIPIENT_PROJECTION_VERIFIED=true');

const missingAccount = createConnection({
    account: false,
});

const unavailableAccount = await service.inspect(
    candidate,
    missingAccount,
);

assert.equal(
    unavailableAccount.reason,
    'ACCOUNT_RECIPIENT_UNAVAILABLE',
);

assert.equal(missingAccount.calls.length, 1);

const missingDomain = createConnection({
    domain: false,
});

const unavailableDomain = await service.inspect(
    candidate,
    missingDomain,
);

assert.equal(
    unavailableDomain.reason,
    'BUSINESS_STATE_UNAVAILABLE',
);

assert.equal(unavailableDomain.deliveryAllowed, false);
assert.equal(eligibilityCalls, 7);

console.log('UNAVAILABLE_ACCOUNT_BLOCKED=true');
console.log('UNAVAILABLE_OR_UNOWNED_DOMAIN_BLOCKED=true');
console.log('ELIGIBILITY_NOT_CALLED_FOR_INVALID_DOMAIN=true');

const unexpectedAuthorization =
    createBusinessCommunicationPreflight({
        async inspectEligibility() {
            return {
                eligible: true,
                deliveryAllowed: true,
            };
        },
    });

await assert.rejects(
    () => unexpectedAuthorization.inspect(
        candidate,
        createConnection(),
    ),
    /Unexpected communication delivery authorization/,
);

const malformedEligibility =
    createBusinessCommunicationPreflight({
        async inspectEligibility() {
            return {};
        },
    });

await assert.rejects(
    () => malformedEligibility.inspect(
        candidate,
        createConnection(),
    ),
    /Invalid canonical eligibility result/,
);

await assert.rejects(
    () => service.inspect(candidate, {}),
    /transaction is required/,
);

await assert.rejects(
    () => createTrustedBusinessDeliveryPreflight(),
    /fingerprint key required/,
);

assert.equal(
    getBusinessCommunicationPreflightCapabilities()
        .externalDelivery,
    false,
);

console.log('UNEXPECTED_AUTHORIZATION_REJECTED=true');
console.log('INVALID_ELIGIBILITY_RESULT_REJECTED=true');
console.log('TRANSACTION_BOUNDARY_VERIFIED=true');
console.log('MISSING_FINGERPRINT_KEY_REJECTED=true');
console.log('EXTERNAL_DELIVERY_REMAINS_LOCKED=true');
console.log('OFFLINE_COMMUNICATION_PREFLIGHT_CONTRACTS_VERIFIED=true');