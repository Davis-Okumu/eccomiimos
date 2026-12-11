import assert from 'node:assert/strict';

import {
    createRegistrationPolicy,
    hasCurrentLegalAcceptance,
    normalizeRegistrationRecord,
} from './registration.policy.js';

import {
    createRegistrationService,
} from './registration.core.js';

const configuration = {
    CLIENT_REGISTRATION_ENABLED: 'true',
    CLIENT_TERMS_VERSION: '2026.1',
    CLIENT_PRIVACY_VERSION: '2026.1',
};

const verification = {
    emailVerificationRequired: true,
    emailDeliveryConfigured: true,
    minimumPasswordLength: 12,
    maximumPasswordLength: 128,
};

assert.equal(
    createRegistrationPolicy({}).enabled,
    false,
);

assert.equal(
    createRegistrationPolicy(
        configuration,
        {
            ...verification,
            emailVerificationRequired: false,
        },
    ).enabled,
    false,
);

assert.equal(
    createRegistrationPolicy(
        configuration,
        {
            ...verification,
            emailDeliveryConfigured: false,
        },
    ).enabled,
    false,
);

assert.equal(
    createRegistrationPolicy(
        {
            ...configuration,
            CLIENT_TERMS_VERSION: '',
        },
        verification,
    ).enabled,
    false,
);

console.log(
    'REGISTRATION_FAIL_CLOSED_BY_DEFAULT=true',
);

console.log(
    'MANDATORY_EMAIL_VERIFICATION_ENFORCED=true',
);

const policy = createRegistrationPolicy(
    configuration,
    verification,
);

assert.equal(policy.enabled, true);
assert.equal(
    policy.registrationCreatesSession,
    false,
);

const input = {
    firstName: 'Synthetic',
    lastName: 'Customer',
    email: 'CUSTOMER@example.invalid',
    password: 'SyntheticPassword123!',
    clientType: 'individual',

    termsAccepted: true,
    privacyAccepted: true,

    termsVersion: '2026.1',
    privacyVersion: '2026.1',
};

assert.equal(
    hasCurrentLegalAcceptance(
        input,
        policy,
    ),
    true,
);

assert.equal(
    hasCurrentLegalAcceptance(
        {
            ...input,
            termsAccepted: false,
        },
        policy,
    ),
    false,
);

assert.equal(
    hasCurrentLegalAcceptance(
        {
            ...input,
            privacyVersion: 'old-version',
        },
        policy,
    ),
    false,
);

console.log(
    'CURRENT_LEGAL_CONSENT_REQUIRED=true',
);

const normalized =
    normalizeRegistrationRecord(
        {
            ...input,
            administratorId: 'untrusted',
            role: 'super_admin',
            marketingEmail: true,
        },
        policy,
    );

assert.equal(
    normalized.email,
    'customer@example.invalid',
);

assert.equal(
    Object.hasOwn(normalized, 'role'),
    false,
);

assert.equal(
    Object.hasOwn(normalized, 'password'),
    false,
);

assert.equal(
    Object.hasOwn(
        normalized,
        'marketingEmail',
    ),
    false,
);

console.log(
    'PRIVILEGE_AND_MARKETING_INJECTION_EXCLUDED=true',
);

const transaction = Object.freeze({
    synthetic: true,
});

const events = [];

let existing = false;
let failAudit = false;

const register = createRegistrationService({
    async transaction(operation) {
        events.push('transaction');

        return operation(transaction);
    },

    async hashPassword(password) {
        assert.equal(
            password,
            input.password,
        );

        events.push('hash');

        return 'synthetic-password-hash';
    },

    async findByEmail(email, executor) {
        assert.equal(
            email,
            'customer@example.invalid',
        );

        assert.equal(
            executor,
            transaction,
        );

        events.push('lookup');

        return existing
            ? { id: '10' }
            : null;
    },

    async insertAccount(
        account,
        hash,
        executor,
    ) {
        assert.equal(executor, transaction);

        assert.equal(
            Object.hasOwn(account, 'password'),
            false,
        );

        assert.equal(
            hash,
            'synthetic-password-hash',
        );

        events.push('account');

        return {
            id: '10',
            publicId: 'synthetic-public-id',
        };
    },

    async insertPreferences(
        accountId,
        executor,
    ) {
        assert.equal(accountId, '10');
        assert.equal(executor, transaction);

        events.push('preferences');
    },

    async recordPasswordHistory(
        accountId,
        hash,
        executor,
    ) {
        assert.equal(accountId, '10');
        assert.equal(executor, transaction);

        events.push('password-history');
    },

    async recordRegistrationAudit(
        data,
        executor,
    ) {
        assert.equal(executor, transaction);

        assert.equal(
            Object.hasOwn(data, 'password'),
            false,
        );

        events.push('audit');

        if (failAudit) {
            throw new Error(
                'Synthetic audit failure',
            );
        }
    },

    isConflict() {
        return false;
    },

    unavailableError() {
        return new Error(
            'REGISTRATION_DISABLED',
        );
    },

    legalVersionError() {
        return new Error(
            'LEGAL_VERSION_MISMATCH',
        );
    },
});

const result = await register({
    input,
    policy,
});

assert.deepEqual(
    events,
    [
        'hash',
        'transaction',
        'lookup',
        'account',
        'preferences',
        'password-history',
        'audit',
    ],
);

assert.equal(result.accepted, true);

assert.deepEqual(
    Object.keys(result).sort(),
    ['accepted', 'message'],
);

console.log(
    'TRANSACTIONAL_REGISTRATION_CONTRACT_VERIFIED=true',
);

console.log(
    'PASSWORD_HISTORY_AND_AUDIT_VERIFIED=true',
);

events.length = 0;
existing = true;

const duplicate = await register({
    input,
    policy,
});

assert.deepEqual(
    result,
    duplicate,
);

assert.deepEqual(
    events,
    [
        'hash',
        'transaction',
        'lookup',
    ],
);

console.log(
    'EXISTING_ACCOUNT_NOT_OVERWRITTEN=true',
);

console.log(
    'GENERIC_DUPLICATE_RESPONSE_VERIFIED=true',
);

events.length = 0;

await assert.rejects(
    register({
        input,
        policy: {
            ...policy,
            enabled: false,
        },
    }),
    /REGISTRATION_DISABLED/,
);

assert.equal(events.length, 0);

await assert.rejects(
    register({
        input: {
            ...input,
            privacyAccepted: false,
        },
        policy,
    }),
    /LEGAL_VERSION_MISMATCH/,
);

assert.equal(events.length, 0);

console.log(
    'DISABLED_AND_UNCONSENTED_REQUESTS_REJECTED=true',
);

existing = false;
failAudit = true;

await assert.rejects(
    register({ input, policy }),
    /Synthetic audit failure/,
);

console.log(
    'AUDIT_FAILURE_PROPAGATION_VERIFIED=true',
);

console.log(
    'OFFLINE_CUSTOMER_REGISTRATION_CONTRACTS_VERIFIED=true',
);