import {
    createCustomerAuthRouter,
} from '../modules/auth/client/auth.routes.js';

import {
    authenticateClientSession,
} from '../middleware/authenticate-client.middleware.js';

import {
    createCustomerAuditRouter,
} from '../modules/audit/client/index.js';

import {
    createInterfaceRouter,
} from './interface-router.js';

/**
 * Built-in customer modules.
 *
 * Each invocation creates independent router instances.
 *
 * Customer audit exposes only the authenticated customer's
 * own activity and privacy requests.
 *
 * Administrator security events and retention management
 * are not available through this interface.
 */
function createBuiltInClientModules() {
    return [
        {
            name: 'audit',
            router: createCustomerAuditRouter(),
        },
    ];
}

/**
 * Preserve additional customer modules while preventing
 * replacement or duplication of built-in security modules.
 */
function mergeClientModules(additionalModules = []) {
    if (!Array.isArray(additionalModules)) {
        throw new TypeError(
            'Customer modules must be an array.',
        );
    }

    const modules = createBuiltInClientModules();

    const registeredNames = new Set(
        modules.map(({ name }) => name),
    );

    for (const entry of additionalModules) {
        if (
            !entry ||
            typeof entry !== 'object' ||
            Array.isArray(entry) ||
            typeof entry.name !== 'string' ||
            typeof entry.router !== 'function'
        ) {
            throw new TypeError(
                'Invalid customer module registration.',
            );
        }

        if (
            entry.name === 'auth' ||
            registeredNames.has(entry.name)
        ) {
            throw new TypeError(
                'Duplicate customer module registration.',
            );
        }

        registeredNames.add(entry.name);

        modules.push(entry);
    }

    return modules;
}

/**
 * Create the authenticated customer API interface.
 *
 * Caller-supplied options cannot replace the built-in
 * authentication router, session resolver or module list.
 *
 * The shared interface router validates every registered
 * module against the customer interface registry.
 */
export function createClientRouter(options = {}) {
    if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options)
    ) {
        throw new TypeError(
            'Invalid customer router options.',
        );
    }

    const modules = mergeClientModules(
        options.modules,
    );

    return createInterfaceRouter('client', {
        ...options,
        modules,
        authenticationRouter: createCustomerAuthRouter(),
        authenticateSession: authenticateClientSession,
    });
}