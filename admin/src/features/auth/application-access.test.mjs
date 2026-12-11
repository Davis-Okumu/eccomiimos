import assert from 'node:assert/strict';

import {
    normalizeSessionPermissions,
    isVerifiedApplicationSession,
    hasSessionPermission,
    resolveApplicationAccess,
    shouldInvalidateSession,
} from './application-access.policy.mjs';

import {
    createSessionController,
} from './auth-session.core.mjs';

const permissions =
    normalizeSessionPermissions([
        {
            code: 'projects.read.own',
            resource: 'projects',
            action: 'read',
            accessScope: 'own',
        },
        {
            code: 'projects.update.assigned',
            resource: 'projects',
            action: 'update',
            accessScope: 'assigned',
        },
    ]);

function session(actorType, overrides = {}) {
    return {
        status: 'authenticated',
        isAuthenticated: true,
        actor: {
            actorType,
            actorPublicId: 'synthetic-account',
        },
        sessionPublicId: 'synthetic-session',
        requirements: [],
        permissions,
        ...overrides,
    };
}

const customer = session('client');
const administrator = session('admin');

assert.equal(
    isVerifiedApplicationSession(
        customer,
        'client',
    ),
    true,
);

assert.equal(
    isVerifiedApplicationSession(
        customer,
        'admin',
    ),
    false,
);

assert.equal(
    isVerifiedApplicationSession(
        session('client', {
            sessionPublicId: null,
        }),
        'client',
    ),
    false,
);

assert.equal(
    isVerifiedApplicationSession(
        session('admin', {
            requirements: ['mfa_verification'],
        }),
        'admin',
    ),
    false,
);

console.log(
    'VERIFIED_SESSION_REQUIREMENTS_ENFORCED=true',
);

console.log(
    'CROSS_INTERFACE_SESSIONS_REJECTED=true',
);

assert.equal(
    hasSessionPermission(
        customer,
        'client',
        {
            resource: 'projects',
            action: 'read',
            accessScope: 'own',
        },
    ),
    true,
);

assert.equal(
    hasSessionPermission(
        customer,
        'client',
        {
            resource: 'projects',
            action: 'update',
            accessScope: 'assigned',
        },
    ),
    false,
);

assert.equal(
    hasSessionPermission(
        administrator,
        'admin',
        {
            resource: 'projects',
            action: 'update',
            accessScope: 'assigned',
        },
    ),
    true,
);

assert.equal(
    hasSessionPermission(
        administrator,
        'admin',
        {
            resource: 'projects',
            action: 'update',
            accessScope: 'all',
        },
    ),
    false,
);

assert.equal(
    hasSessionPermission(
        administrator,
        'admin',
        {
            resource: 'projects',
            action: 'delete',
            accessScope: 'own',
        },
    ),
    false,
);

console.log(
    'EXACT_PERMISSION_SCOPE_ENFORCED=true',
);

console.log(
    'CUSTOMER_OWNERSHIP_SCOPE_ENFORCED=true',
);

assert.throws(() =>
    normalizeSessionPermissions([
        {
            code: 'injected',
            resource: 'projects',
            action: 'read',
            accessScope: '*',
        },
    ]),
);

assert.throws(() =>
    normalizeSessionPermissions([
        {
            code: {},
            resource: 'projects',
            action: 'read',
            accessScope: 'own',
        },
    ]),
);

assert.equal(
    Object.isFrozen(permissions),
    true,
);

assert.equal(
    Object.isFrozen(permissions[0]),
    true,
);

console.log(
    'INVALID_PERMISSION_RECORDS_REJECTED=true',
);

for (const actorType of ['client', 'admin']) {
    assert.equal(
        resolveApplicationAccess({
            actorType,
            authenticationEnabled: false,
            previewEnabled: true,
            session: null,
        }),
        'preview',
    );

    assert.equal(
        resolveApplicationAccess({
            actorType,
            authenticationEnabled: false,
            previewEnabled: false,
            session: session(actorType),
        }),
        'disabled',
    );

    assert.equal(
        resolveApplicationAccess({
            actorType,
            authenticationEnabled: true,
            previewEnabled: true,
            session: null,
        }),
        'authentication_required',
    );

    assert.equal(
        resolveApplicationAccess({
            actorType,
            authenticationEnabled: true,
            previewEnabled: true,
            session: session(actorType),
        }),
        'verified',
    );

    assert.equal(
        resolveApplicationAccess({
            actorType,
            authenticationEnabled: true,
            previewEnabled: true,
            session: {
                status: 'restricted',
                isAuthenticated: false,
            },
        }),
        'authentication_required',
    );
}

console.log(
    'PREVIEW_AND_AUTHENTICATED_ACCESS_ISOLATED=true',
);

assert.equal(
    shouldInvalidateSession({
        currentSession: customer,
        requestSession: customer,
        status: 401,
        actorType: 'client',
    }),
    true,
);

assert.equal(
    shouldInvalidateSession({
        currentSession: customer,
        requestSession: customer,
        status: 403,
        actorType: 'client',
    }),
    false,
);

assert.equal(
    shouldInvalidateSession({
        currentSession: customer,
        requestSession: session('client'),
        status: 401,
        actorType: 'client',
    }),
    false,
);

console.log(
    'EXPIRED_SESSION_INVALIDATION_VERIFIED=true',
);

console.log(
    'STALE_HTTP_FAILURE_CANNOT_REVOKE_NEW_SESSION=true',
);

let token = null;

const controller = createSessionController({
    actorType: 'client',
    isEnabled: () => true,

    adapter: {
        async restore() {
            return {
                kind: 'session',

                session: {
                    actorType: 'client',
                    actorPublicId:
                        'synthetic-account',

                    mfaRequired: false,
                    mfaVerified: false,
                    emailVerificationRequired: false,
                    emailVerified: true,
                    mustChangePassword: false,
                },

                sessionPublicId:
                    'synthetic-session',

                permissions,

                csrfToken:
                    'A'.repeat(43),
            };
        },

        async login() {
            return this.restore();
        },

        async logout() {
            return {
                kind: 'anonymous',
            };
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

const restored = await controller.restore();

assert.equal(
    restored.permissions.length,
    permissions.length,
);

assert.equal(
    hasSessionPermission(
        restored,
        'client',
        {
            resource: 'projects',
            action: 'read',
            accessScope: 'own',
        },
    ),
    true,
);

controller.forgetLocalSession();

assert.equal(
    controller.getSnapshot()
        .permissions.length,
    0,
);

assert.equal(token, null);

console.log(
    'SESSION_PERMISSION_PROPAGATION_VERIFIED=true',
);

console.log(
    'PRIVATE_PERMISSIONS_CLEARED_ON_INVALIDATION=true',
);

console.log(
    'OFFLINE_APPLICATION_ACCESS_CONTRACTS_VERIFIED=true',
);