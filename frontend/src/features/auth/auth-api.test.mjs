import assert from 'node:assert/strict';

import {
    createAuthenticationApi,
} from './auth-api.adapter.mjs';

import {
    normalizeIdentity,
    normalizeMfaChallenge,
    AUTH_ENDPOINTS,
} from './auth-api.contract.mjs';

import {
    createSessionController,
} from './auth-session.core.mjs';

const TOKEN = 'A'.repeat(43);

const success = data => ({
    success: true,
    data,
});

function identity(actorType, overrides = {}) {
    return success({
        actorType,
        publicId: 'synthetic-account',
        sessionPublicId: 'synthetic-session',

        mfaRequired: false,
        mfaVerified: false,

        emailVerified: true,
        emailVerificationRequired: false,

        passwordChangeRequired: false,
        fullyAuthenticated: true,
        permissions: [],

        ...overrides,
    });
}

function fixture({
    actorType = 'client',
    enabled = true,
    identityOverride = {},
    loginIdentityOverride = {},
    logoutConfirmed = true,
    restoreStatus = null,
} = {}) {
    const calls = [];

    let csrfToken = TOKEN;

    const client = {
        async request(config) {
            const {
                method,
                url,
                headers,
                data,
            } = config;

            calls.push({
                method,
                url,
                headers,
                data,
                withCredentials:
                    config.withCredentials,
            });

            const path = url.replace(
                `/${actorType}/auth`,
                '',
            );

            if (path === '/login') {
                return {
                    data: success({
                        account: {
                            publicId:
                                'synthetic-account',
                        },

                        sessionPublicId:
                            'synthetic-session',

                        mfaEnrollmentRequired: false,
                        csrfToken: TOKEN,

                        ...loginIdentityOverride,
                    }),
                };
            }

            if (path === '/me') {
                if (restoreStatus) {
                    throw {
                        response: {
                            status: restoreStatus,
                        },
                    };
                }

                return {
                    data: identity(
                        actorType,
                        identityOverride,
                    ),
                };
            }

            if (path === '/csrf') {
                return {
                    data: success({
                        csrfToken: TOKEN,
                    }),
                };
            }

            if (path === '/logout') {
                return {
                    data: success({
                        loggedOut: logoutConfirmed,
                    }),
                };
            }

            if (
                path ===
                '/password/reset/request'
            ) {
                return {
                    data: success({
                        accepted: true,
                    }),
                };
            }

            if (
                path ===
                '/password/reset/confirm'
            ) {
                return {
                    data: success({
                        passwordReset: true,
                        reauthenticationRequired: true,
                    }),
                };
            }

            throw new Error('Unexpected offline call.');
        },
    };

    const api = createAuthenticationApi({
        actorType,
        client,
        isEnabled: () => enabled,
        getCsrfToken: () => csrfToken,
    });

    const controller = createSessionController({
        actorType,

        isEnabled: () => enabled,

        adapter: api,

        csrf: {
            set(value) {
                csrfToken = value;
            },

            clear() {
                csrfToken = null;
            },
        },
    });

    return {
        api,
        calls,
        controller,
        getToken: () => csrfToken,
    };
}

for (const actorType of ['client', 'admin']) {
    const mock = fixture({ actorType });

    const state = await mock.controller.restore();

    assert.equal(state.isAuthenticated, true);

    assert.deepEqual(
        mock.calls.map(call => [
            call.method,
            call.url,
        ]),
        [
            ['GET', `/${actorType}/auth/me`],
            ['POST', `/${actorType}/auth/csrf`],
            ['GET', `/${actorType}/auth/me`],
        ],
    );

    assert.equal(mock.getToken(), TOKEN);

    assert.equal(
        mock.calls.every(
            call => call.withCredentials,
        ),
        true,
    );
}

console.log('COOKIE_SESSION_RESTORATION_VERIFIED=true');
console.log('AUTHENTICATION_NAMESPACES_VERIFIED=true');
console.log('CSRF_RECOVERY_SEQUENCE_VERIFIED=true');

const login = fixture();

const loginState = await login.controller.signIn({
    email: ' example@example.invalid ',
    password: 'synthetic-password',
    actorType: 'admin',
    permissions: ['unauthorized'],
});

assert.equal(loginState.isAuthenticated, true);

assert.deepEqual(
    login.calls[0].data,
    {
        email: 'example@example.invalid',
        password: 'synthetic-password',
    },
);

assert.equal(
    login.calls[1].url,
    '/client/auth/me',
);

assert.equal(
    JSON.stringify(loginState).includes(
        'synthetic-password',
    ),
    false,
);

console.log('LOGIN_BODY_ALLOWLIST_VERIFIED=true');
console.log('SERVER_IDENTITY_VERIFICATION_REQUIRED=true');

const restricted = fixture({
    identityOverride: {
        mfaRequired: true,
        mfaVerified: false,
        fullyAuthenticated: false,
    },
});

const restrictedState =
    await restricted.controller.restore();

assert.equal(
    restrictedState.isAuthenticated,
    false,
);

assert.deepEqual(
    restrictedState.requirements,
    ['mfa_verification'],
);

console.log('RESTRICTED_SESSION_BLOCKED=true');

assert.throws(() => {
    normalizeIdentity(
        'admin',
        identity('client'),
    );
});

assert.throws(() => {
    normalizeIdentity(
        'client',
        identity('client', {
            passwordChangeRequired: true,
            fullyAuthenticated: true,
        }),
    );
});

assert.throws(() => {
    normalizeIdentity(
        'client',
        identity('client', {
            mfaRequired: true,
            fullyAuthenticated: false,
            permissions: [{ code: 'forbidden' }],
        }),
    );
});

console.log('INCONSISTENT_IDENTITY_REJECTED=true');

const mismatched = fixture({
    loginIdentityOverride: {
        sessionPublicId: 'unexpected-session',
    },
});

assert.equal(
    (
        await mismatched.controller.signIn({
            email: 'example@example.invalid',
            password: 'synthetic-password',
        })
    ).isAuthenticated,
    false,
);

console.log('LOGIN_SESSION_MISMATCH_REJECTED=true');

const signedOut = await login.controller.signOut();

assert.equal(
    signedOut.status,
    'anonymous',
);

assert.equal(
    login.calls.at(-1).headers['X-CSRF-Token'],
    TOKEN,
);

assert.equal(login.getToken(), null);

console.log('CSRF_PROTECTED_LOGOUT_VERIFIED=true');

const failedLogout = fixture({
    logoutConfirmed: false,
});

await failedLogout.controller.restore();

assert.equal(
    (
        await failedLogout.controller.signOut()
    ).errorCode,
    'LOGOUT_NOT_CONFIRMED',
);

console.log('UNCONFIRMED_LOGOUT_REJECTED=true');

const anonymous = fixture({
    restoreStatus: 401,
});

assert.equal(
    (await anonymous.controller.restore()).status,
    'anonymous',
);

assert.equal(anonymous.calls.length, 1);

const unavailable = fixture({
    restoreStatus: 503,
});

assert.equal(
    (await unavailable.controller.restore()).status,
    'unavailable',
);

console.log('SESSION_FAILURE_CLASSIFICATION_VERIFIED=true');

const disabled = fixture({
    enabled: false,
});

await disabled.controller.restore();

await disabled.controller.signIn({
    email: 'example@example.invalid',
    password: 'synthetic-password',
});

await assert.rejects(
    disabled.api.requestReset(
        'example@example.invalid',
    ),
    /AUTHENTICATION_DISABLED/,
);

assert.equal(disabled.calls.length, 0);

console.log('DISABLED_TRANSPORT_MAKES_NO_REQUESTS=true');

assert.deepEqual(
    normalizeMfaChallenge({
        code: '123456',
    }),
    { code: '123456' },
);

assert.throws(() => {
    normalizeMfaChallenge({
        code: '123456',
        recoveryCode: 'synthetic-code',
    });
});

assert.throws(() => {
    normalizeMfaChallenge({
        code: 'invalid',
    });
});

console.log('MFA_INPUT_CONTRACT_VERIFIED=true');

const recovery = fixture();

assert.equal(
    (
        await recovery.api.requestReset(
            'example@example.invalid',
        )
    ).accepted,
    true,
);

assert.equal(
    (
        await recovery.api.confirmReset({
            token: 'synthetic-offline-reset-token',
            password: 'synthetic-password',
        })
    ).reauthenticationRequired,
    true,
);

assert.deepEqual(
    recovery.calls.at(-1).data,
    {
        token: 'synthetic-offline-reset-token',
        password: 'synthetic-password',
    },
);

assert.equal(
    recovery.controller.getSnapshot().isAuthenticated,
    false,
);

console.log('PASSWORD_RESET_CONTRACT_VERIFIED=true');
console.log('PASSWORD_RESET_DOES_NOT_AUTHENTICATE=true');

assert.equal(
    Object.values(AUTH_ENDPOINTS).some(
        ([, path]) => path === '/register',
    ),
    false,
);

console.log('UNIMPLEMENTED_REGISTRATION_NOT_EXPOSED=true');

console.log('OFFLINE_AUTHENTICATION_API_CONTRACTS_VERIFIED=true');