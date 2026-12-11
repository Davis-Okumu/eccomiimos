import {
    createAdministratorOutboxRouter,
} from '../outbox/admin/outbox.routes.js';

import {
    createAdministratorAuthRouter,
} from '../modules/auth/admin/auth.routes.js';

import {
    authenticateAdminSession,
} from '../middleware/authenticate-admin.middleware.js';

import {
    createAdminRolesRouter,
} from '../modules/roles/admin/roles.routes.js';

import {
    createAdminPermissionsRouter,
} from '../modules/permissions/admin/permissions.routes.js';

import {
    createAdministratorAuditRouter,
} from '../modules/audit/admin/index.js';

import {
    createInterfaceRouter,
} from './interface-router.js';

/**
 * Built-in administrator modules.
 *
 * Each invocation creates independent router instances.
 *
 * Roles and permissions manage authorized account scopes.
 * Audit provides administrator activity, security events,
 * privacy request management and retention review.
 */
function createBuiltInAdminModules() {
    return [
        {
            name: 'roles',
            router: createAdminRolesRouter(),
        },
        {
            name: 'permissions',
            router: createAdminPermissionsRouter(),
        },
        {
            name: 'audit',
            router: createAdministratorAuditRouter(),
        },
        {
            name: 'outbox',
            router: createAdministratorOutboxRouter(),
        },
    ];
}

/**
 * Preserve additional module registrations while ensuring
 * built-in security modules cannot be replaced or duplicated.
 */
function mergeAdminModules(additionalModules = []) {
    if (!Array.isArray(additionalModules)) {
        throw new TypeError(
            'Administrator modules must be an array.',
        );
    }

    const modules = createBuiltInAdminModules();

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
                'Invalid administrator module registration.',
            );
        }

        if (
            entry.name === 'auth' ||
            registeredNames.has(entry.name)
        ) {
            throw new TypeError(
                'Duplicate administrator module registration.',
            );
        }

        registeredNames.add(entry.name);

        modules.push(entry);
    }

    return modules;
}

/**
 * Create the authenticated administrator API interface.
 *
 * Caller-supplied options cannot replace the built-in
 * authentication router, session resolver or module list.
 */
export function createAdminRouter(options = {}) {
    if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options)
    ) {
        throw new TypeError(
            'Invalid administrator router options.',
        );
    }

    const modules = mergeAdminModules(
        options.modules,
    );

    return createInterfaceRouter('admin', {
        ...options,
        modules,
        authenticationRouter: createAdministratorAuthRouter(),
        authenticateSession: authenticateAdminSession,
    });
}