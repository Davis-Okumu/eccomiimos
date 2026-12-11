import assert from 'node:assert/strict';

import {
    SESSION_STATUS,
    evaluateSession,
    createSessionController,
} from './auth-session.core.mjs';

const TOKEN = 'synthetic_offline_csrf_token_12345';

function session(actorType = 'client', overrides = {}) {
    return {
        actorType,
        actorPublicId: 'synthetic-account-001',
        mfaRequired: false,
        mfaVerified: false,
        emailVerificationRequired: false,
        emailVerified: false,
        mustChangePassword: false,
        ...overrides,
    };
}

function sessionResult(actorType, overrides = {}) {
    return {
        kind: 'session',
        session: session(actorType, overrides),
        csrfToken: TOKEN,
    };
}

function harness({
    actorType = 'client',
    enabled = true,
    restore,
    login,
    logout,
} = {}) {
    let token = null;
    let requests = 0;

    const controller = createSessionController({
        actorType,
        isEnabled: () => enabled,

        adapter: {
            async restore() {
                requests++;

                return restore
                    ? restore()
                    : sessionResult(actorType);
            },

            async login(credentials) {
                requests++;

                return login
                    ? login(credentials)
                    : sessionResult(actorType);
            },

            async logout() {
                requests++;

                return logout
                    ? logout(token)
                    : { kind: 'anonymous' };
            },
        },

        csrf: {
            set(value) {
                token = value;
            },

            clear() {
                token = null;
            },
        },
    });

    return {
        controller,
        getToken: () => token,
        getRequests: () => requests,
    };
}

for (const actorType of ['client', 'admin']) {
    const state = evaluateSession(
        actorType,
        session(actorType),
    );

    assert.equal(
        state.isAuthenticated,
        true,
    );

    assert.equal(
        state.status,
        SESSION_STATUS.AUTHENTICATED,
    );
}

console.log('VALID_FULL_SESSION_VERIFIED=true');

assert.throws(() => {
    evaluateSession(
        'admin',
        session('client'),
    );
});

assert.throws(() => {
    evaluateSession(
        'client',
        session('admin'),
    );
});

console.log('ACTOR_ISOLATION_VERIFIED=true');

assert.throws(() => {
    evaluateSession('public', session());
});

assert.throws(() => {
    evaluateSession('client', {
        actorType: 'client',
        actorPublicId: 'synthetic-account',
    });
});

console.log('INCOMPLETE_SESSIONS_REJECTED=true');

const restricted = evaluateSession(
    'client',
    session('client', {
        mfaRequired: true,
        emailVerificationRequired: true,
        mustChangePassword: true,
    }),
);

assert.equal(
    restricted.status,
    SESSION_STATUS.RESTRICTED,
);

assert.equal(
    restricted.isAuthenticated,
    false,
);

assert.deepEqual(
    restricted.requirements,
    [
        'password_change',
        'mfa_verification',
        'email_verification',
    ],
);

assert.equal(
    evaluateSession(
        'admin',
        session('admin', {
            mfaRequired: true,
            mfaVerified: false,
        }),
    ).isAuthenticated,
    false,
);

console.log('AUTHENTICATION_RESTRICTIONS_VERIFIED=true');

const completed = evaluateSession(
    'client',
    session('client', {
        mfaRequired: true,
        mfaVerified: true,
        emailVerificationRequired: true,
        emailVerified: true,
    }),
);

assert.equal(completed.isAuthenticated, true);

console.log('COMPLETED_REQUIREMENTS_VERIFIED=true');

const disabled = harness({ enabled: false });

await disabled.controller.restore();

await disabled.controller.signIn({
    email: 'example@example.invalid',
    password: 'synthetic-password',
});

await disabled.controller.signOut();

assert.equal(disabled.getRequests(), 0);

assert.equal(
    disabled.controller.getSnapshot().status,
    SESSION_STATUS.DISABLED,
);

console.log('DISABLED_AUTHENTICATION_MAKES_NO_REQUESTS=true');

const customer = harness();

const restored = await customer.controller.restore();

assert.equal(restored.isAuthenticated, true);
assert.equal(customer.getToken(), TOKEN);

assert.equal(
    Object.hasOwn(restored, 'csrfToken'),
    false,
);

assert.equal(
    Object.hasOwn(restored, 'password'),
    false,
);

console.log('SESSION_RESTORATION_VERIFIED=true');
console.log('CSRF_STATE_ISOLATION_VERIFIED=true');

let loginReceived = false;

const login = harness({
    login(credentials) {
        loginReceived =
            credentials.password === 'synthetic-password';

        return sessionResult('client');
    },
});

const loggedIn = await login.controller.signIn({
    email: 'example@example.invalid',
    password: 'synthetic-password',
});

assert.equal(loginReceived, true);

assert.equal(
    loggedIn.isAuthenticated,
    true,
);

assert.equal(
    JSON.stringify(loggedIn).includes('synthetic-password'),
    false,
);

console.log('CREDENTIALS_EXCLUDED_FROM_SESSION_STATE=true');

let logoutToken = null;

const administrator = harness({
    actorType: 'admin',

    logout(token) {
        logoutToken = token;

        return { kind: 'anonymous' };
    },
});

await administrator.controller.restore();

const loggedOut = await administrator.controller.signOut();

assert.equal(logoutToken, TOKEN);
assert.equal(administrator.getToken(), null);

assert.equal(
    loggedOut.status,
    SESSION_STATUS.ANONYMOUS,
);

assert.equal(loggedOut.isAuthenticated, false);

console.log('CSRF_PROTECTED_LOGOUT_CONTRACT_VERIFIED=true');

const failedLogout = harness({
    logout() {
        throw new Error('Synthetic network failure.');
    },
});

await failedLogout.controller.restore();

const logoutFailure =
    await failedLogout.controller.signOut();

assert.equal(
    logoutFailure.status,
    SESSION_STATUS.UNAVAILABLE,
);

assert.equal(
    logoutFailure.errorCode,
    'LOGOUT_NOT_CONFIRMED',
);

assert.equal(failedLogout.getToken(), null);

console.log('FAILED_LOGOUT_DOES_NOT_CLAIM_SUCCESS=true');

const invalid = harness({
    restore() {
        return {
            ...sessionResult('client'),
            csrfToken: null,
        };
    },
});

const rejected = await invalid.controller.restore();

assert.equal(
    rejected.status,
    SESSION_STATUS.UNAVAILABLE,
);

assert.equal(rejected.isAuthenticated, false);
assert.equal(invalid.getToken(), null);

console.log('MISSING_CSRF_RESULT_REJECTED=true');

const crossed = harness({
    actorType: 'admin',

    restore() {
        return sessionResult('client');
    },
});

assert.equal(
    (await crossed.controller.restore()).isAuthenticated,
    false,
);

console.log('CROSS_INTERFACE_RESULT_REJECTED=true');

let resolvePending;

const pending = harness({
    restore() {
        return new Promise(resolve => {
            resolvePending = resolve;
        });
    },
});

const outstanding = pending.controller.restore();

await assert.rejects(
    pending.controller.signIn({}),
    /AUTH_OPERATION_IN_PROGRESS/,
);

pending.controller.forgetLocalSession();

resolvePending(sessionResult('client'));

await outstanding;

assert.equal(
    pending.controller.getSnapshot().isAuthenticated,
    false,
);

assert.equal(pending.getToken(), null);

console.log('OVERLAPPING_AUTHENTICATION_BLOCKED=true');
console.log('STALE_SESSION_RESULT_DISCARDED=true');

const observable = harness();

let notifications = 0;

const unsubscribe = observable.controller.subscribe(() => {
    notifications++;
});

await observable.controller.restore();

assert.equal(notifications >= 2, true);

unsubscribe();

const previous = notifications;

await observable.controller.signOut();

assert.equal(notifications, previous);

console.log('SESSION_SUBSCRIPTION_VERIFIED=true');
console.log('OFFLINE_AUTHENTICATION_CONTRACTS_VERIFIED=true');