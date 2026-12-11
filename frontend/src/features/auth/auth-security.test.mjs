import assert from 'node:assert/strict';

import {
    normalizeSecurityInput,
    normalizeEnrollment,
    normalizeVerificationChallenge,
    normalizeRecoveryCodes,
} from './auth-security.contract.mjs';

import {
    createSessionController,
} from './auth-session.core.mjs';

import {
    createAuthenticationApi,
} from './auth-api.adapter.mjs';

const TOKEN = 'A'.repeat(43);
const ROTATED = 'B'.repeat(43);

const identity = {
    actorType: 'client',
    publicId: 'synthetic-account',
    sessionPublicId: 'synthetic-session',
    mfaRequired: true,
    mfaVerified: false,
    emailVerified: true,
    emailVerificationRequired: false,
    passwordChangeRequired: false,
    fullyAuthenticated: false,
    permissions: [],
};

assert.deepEqual(
    normalizeSecurityInput(
        'requestEmailVerification',
        { actorId: 'untrusted' },
    ),
    {},
);

assert.throws(() =>
    normalizeSecurityInput(
        'confirmPasswordReset',
        {
            token: 'invalid',
            password: 'synthetic',
        },
    ),
);

assert.throws(() =>
    normalizeSecurityInput(
        'changePassword',
        {
            currentPassword: 'same',
            newPassword: 'same',
        },
    ),
);

assert.throws(() =>
    normalizeSecurityInput(
        'mfaChallenge',
        {
            code: '123456',
            recoveryCode: 'second-code',
        },
    ),
);

assert.throws(() =>
    normalizeSecurityInput(
        'arbitraryEndpoint',
    ),
);

assert.throws(() =>
    normalizeEnrollment({
        secret: 'not valid',
        challenge: 'invalid',
    }),
);

assert.throws(() =>
    normalizeVerificationChallenge({
        queued: false,
    }),
);

assert.throws(() =>
    normalizeRecoveryCodes([]),
);

console.log(
    'SECURITY_INPUT_CONTRACTS_VERIFIED=true',
);

let token = null;
let serverIdentity = { ...identity };
let enabled = true;

const calls = [];

const client = {
    async request(config) {
        calls.push(config);

        let data;

        switch (config.url) {
            case '/client/auth/me':
                data = serverIdentity;
                break;

            case '/client/auth/csrf':
                data = {
                    csrfToken: TOKEN,
                };
                break;

            case '/client/auth/mfa/challenge':
                assert.equal(
                    config.headers['X-CSRF-Token'],
                    TOKEN,
                );

                assert.deepEqual(
                    config.data,
                    { code: '123456' },
                );

                serverIdentity = {
                    ...identity,
                    sessionPublicId:
                        'rotated-session',
                    mfaVerified: true,
                    fullyAuthenticated: true,
                };

                data = {
                    mfaVerified: true,
                    csrfToken: ROTATED,
                };
                break;

            default:
                throw new Error(
                    'Unexpected offline endpoint.',
                );
        }

        return {
            data: {
                success: true,
                data,
            },
        };
    },
};

const api = createAuthenticationApi({
    actorType: 'client',
    client,
    isEnabled: () => enabled,
    getCsrfToken: () => token,
});

const controller = createSessionController({
    actorType: 'client',
    isEnabled: () => enabled,
    adapter: api,
    csrf: {
        set(value) {
            token = value;
        },
        clear() {
            token = null;
        },
    },
});

let state = await controller.restore();

assert.equal(state.status, 'restricted');
assert.equal(
    state.sessionPublicId,
    'synthetic-session',
);

const result = await controller.performSecurity(
    'mfaChallenge',
    { code: '123456' },
);

assert.equal(
    result.state.isAuthenticated,
    true,
);

assert.equal(token, ROTATED);

assert.equal(
    result.state.sessionPublicId,
    'rotated-session',
);

assert.equal(
    Object.hasOwn(
        controller.getSnapshot(),
        'csrfToken',
    ),
    false,
);

console.log(
    'ROTATED_MFA_SESSION_VERIFIED=true',
);

console.log(
    'SESSION_CSRF_ROTATION_VERIFIED=true',
);

const requestsBefore = calls.length;

enabled = false;

await controller.performSecurity(
    'mfaChallenge',
    { code: '123456' },
);

assert.equal(calls.length, requestsBefore);
assert.equal(token, null);

console.log(
    'DISABLED_SECURITY_TRANSPORT_VERIFIED=true',
);

console.log(
    'OFFLINE_SECURITY_WORKFLOW_CONTRACTS_VERIFIED=true',
);