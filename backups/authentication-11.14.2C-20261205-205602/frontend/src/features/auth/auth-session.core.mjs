const ACTORS = new Set(['client', 'admin']);

export const SESSION_STATUS = Object.freeze({
    DISABLED: 'disabled',
    UNKNOWN: 'unknown',
    ANONYMOUS: 'anonymous',
    BUSY: 'busy',
    RESTRICTED: 'restricted',
    AUTHENTICATED: 'authenticated',
    UNAVAILABLE: 'unavailable',
});

const REQUIREMENT_KEYS = Object.freeze([
    'mfaRequired',
    'mfaVerified',
    'emailVerificationRequired',
    'emailVerified',
    'mustChangePassword',
]);

function requireActor(actorType) {
    if (!ACTORS.has(actorType)) {
        throw new TypeError(
            'Unsupported authentication interface.',
        );
    }
}

function validIdentifier(value) {
    return (
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= 128 &&
        /^[A-Za-z0-9_-]+$/.test(value)
    );
}

function validCsrfToken(value) {
    return (
        typeof value === 'string' &&
        value.length >= 16 &&
        value.length <= 2048 &&
        !/[\s\u0000-\u001f\u007f]/.test(value)
    );
}

function objectRecord(value) {
    return (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
    );
}

/*
 * This is an internal adapter contract.
 *
 * It is deliberately not an assumed HTTP response format.
 * The actual customer/admin API adapters must normalize the
 * authoritative backend response into this form.
 */

export function evaluateSession(actorType, session) {
    requireActor(actorType);

    if (!objectRecord(session)) {
        throw new TypeError('Invalid session contract.');
    }

    if (
        session.actorType !== actorType ||
        !validIdentifier(session.actorPublicId)
    ) {
        throw new TypeError(
            'Session identity does not match this interface.',
        );
    }

    for (const key of REQUIREMENT_KEYS) {
        if (typeof session[key] !== 'boolean') {
            throw new TypeError(
                'Incomplete authentication requirements.',
            );
        }
    }

    const requirements = [];

    if (session.mustChangePassword) {
        requirements.push('password_change');
    }

    if (session.mfaRequired && !session.mfaVerified) {
        requirements.push('mfa_verification');
    }

    if (
        session.emailVerificationRequired &&
        !session.emailVerified
    ) {
        requirements.push('email_verification');
    }

    return Object.freeze({
        actorType,
        actorPublicId: session.actorPublicId,

        requirements: Object.freeze(requirements),

        status: requirements.length
            ? SESSION_STATUS.RESTRICTED
            : SESSION_STATUS.AUTHENTICATED,

        isAuthenticated: requirements.length === 0,
    });
}

function emptyState(status, errorCode = null) {
    return Object.freeze({
        status,
        actor: null,
        requirements: Object.freeze([]),
        isAuthenticated: false,
        errorCode,
    });
}

export function createSessionController({
    actorType,
    isEnabled,
    adapter,
    csrf,
}) {
    requireActor(actorType);

    if (
        typeof isEnabled !== 'function' ||
        !adapter ||
        typeof adapter.restore !== 'function' ||
        typeof adapter.login !== 'function' ||
        typeof adapter.logout !== 'function' ||
        !csrf ||
        typeof csrf.set !== 'function' ||
        typeof csrf.clear !== 'function'
    ) {
        throw new TypeError(
            'Complete authentication dependencies are required.',
        );
    }

    function enabled() {
        return isEnabled() === true;
    }

    let state = emptyState(
        enabled()
            ? SESSION_STATUS.UNKNOWN
            : SESSION_STATUS.DISABLED,
    );

    let active = false;
    let generation = 0;

    const subscribers = new Set();

    function publish(next) {
        state = next;

        for (const listener of subscribers) {
            try {
                listener();
            } catch {
                // Subscriber failures must not alter session state.
            }
        }

        return state;
    }

    function clearSession(status, errorCode = null) {
        csrf.clear();

        return publish(
            emptyState(status, errorCode),
        );
    }

    function applyResult(result) {
        if (!objectRecord(result)) {
            throw new TypeError(
                'Invalid authentication adapter result.',
            );
        }

        if (result.kind === 'anonymous') {
            return clearSession(
                SESSION_STATUS.ANONYMOUS,
            );
        }

        if (
            result.kind !== 'session' ||
            !validCsrfToken(result.csrfToken)
        ) {
            throw new TypeError(
                'Incomplete authenticated session result.',
            );
        }

        const evaluated = evaluateSession(
            actorType,
            result.session,
        );

        csrf.set(result.csrfToken);

        return publish(Object.freeze({
            status: evaluated.status,

            actor: Object.freeze({
                actorType: evaluated.actorType,
                actorPublicId: evaluated.actorPublicId,
            }),

            requirements: evaluated.requirements,

            isAuthenticated: evaluated.isAuthenticated,

            errorCode: null,
        }));
    }

    async function run(operation, input) {
        if (!enabled()) {
            generation++;

            return clearSession(
                SESSION_STATUS.DISABLED,
            );
        }

        if (active) {
            throw new Error('AUTH_OPERATION_IN_PROGRESS');
        }

        if (
            operation !== 'restore' &&
            operation !== 'login' &&
            operation !== 'logout'
        ) {
            throw new TypeError(
                'Unsupported authentication operation.',
            );
        }

        active = true;

        const requestGeneration = ++generation;

        try {
            /*
             * Logout may require the current CSRF token.
             * Keep it until the server-side logout completes.
             */
            if (operation !== 'logout') {
                csrf.clear();
            }

            publish(emptyState(SESSION_STATUS.BUSY));

            const result = operation === 'login'
                ? await adapter.login(input)
                : await adapter[operation]();

            if (requestGeneration !== generation) {
                csrf.clear();
                return state;
            }

            if (!enabled()) {
                return clearSession(
                    SESSION_STATUS.DISABLED,
                );
            }

            if (
                operation === 'logout' &&
                result?.kind !== 'anonymous'
            ) {
                throw new TypeError(
                    'Logout was not confirmed.',
                );
            }

            return applyResult(result);
        } catch {
            if (requestGeneration !== generation) {
                csrf.clear();
                return state;
            }

            /*
             * A failed request must not be represented as a
             * successful authenticated or logged-out session.
             */
            return clearSession(
                SESSION_STATUS.UNAVAILABLE,
                operation === 'logout'
                    ? 'LOGOUT_NOT_CONFIRMED'
                    : 'AUTHENTICATION_REQUEST_FAILED',
            );
        } finally {
            active = false;
        }
    }

    return Object.freeze({
        getSnapshot() {
            return state;
        },

        subscribe(listener) {
            if (typeof listener !== 'function') {
                throw new TypeError(
                    'A session listener is required.',
                );
            }

            subscribers.add(listener);

            return () => {
                subscribers.delete(listener);
            };
        },

        restore() {
            return run('restore');
        },

        signIn(credentials) {
            /*
             * Credentials are passed only to the current
             * operation. They are never stored in session state.
             */
            return run('login', credentials);
        },

        signOut() {
            return run('logout');
        },

        forgetLocalSession() {
            /*
             * This invalidates outstanding operation results.
             * It is not a substitute for server-side logout.
             */
            generation++;

            return clearSession(
                enabled()
                    ? SESSION_STATUS.UNKNOWN
                    : SESSION_STATUS.DISABLED,
            );
        },
    });
}