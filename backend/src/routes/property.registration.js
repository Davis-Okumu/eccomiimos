import {
    validateModuleRegistration,
} from './module-registry.js';

import {
    requireAuthentication,
} from '../middleware/authentication.middleware.js';

/*
 * Deployment activation is deliberately controlled by
 * trusted source configuration.
 *
 * Do not enable before the complete backend has passed
 * database, permission, audit and integration verification.
 */
export const PROPERTY_HTTP_ACTIVATION_ENABLED = false;

const MODULE_NAME = 'properties';

function normalizeOptions(options, label) {
    if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options)
    ) {
        throw new TypeError(
            `Invalid ${label} interface options.`,
        );
    }

    const modules = options.modules ?? [];

    if (!Array.isArray(modules)) {
        throw new TypeError(
            `Invalid ${label} module collection.`,
        );
    }

    for (const entry of modules) {
        if (
            !entry ||
            typeof entry !== 'object' ||
            Array.isArray(entry) ||
            typeof entry.name !== 'string' ||
            typeof entry.router !== 'function'
        ) {
            throw new TypeError(
                `Invalid ${label} module registration.`,
            );
        }

        /*
         * Property registration belongs exclusively to
         * this composition boundary.
         */
        if (entry.name === MODULE_NAME) {
            throw new TypeError(
                `Duplicate or unauthorized ${label} property registration.`,
            );
        }
    }

    return {
        ...options,
        modules: [...modules],
    };
}

function appendPropertyModule(
    options,
    apiInterface,
    router,
) {
    validateModuleRegistration(
        MODULE_NAME,
        apiInterface,
    );

    if (typeof router !== 'function') {
        throw new TypeError(
            `Invalid ${apiInterface} property router.`,
        );
    }

    return {
        ...options,

        modules: [
            ...options.modules,
            Object.freeze({
                name: MODULE_NAME,
                router,
            }),
        ],
    };
}

function extractProtectedRouter(
    handlers,
    expectedGuard,
    label,
) {
    if (
        !Array.isArray(handlers) ||
        handlers.length !== 2 ||
        handlers[0] !== expectedGuard ||
        typeof handlers[1] !== 'function'
    ) {
        throw new TypeError(
            `Invalid ${label} property handler contract.`,
        );
    }

    /*
     * The central interface router already performs
     * real session resolution, account authentication,
     * full authentication and CSRF validation.
     *
     * Mount only the business router. Its internal
     * authorization checks remain in effect.
     */
    return handlers[1];
}

export function registerPropertyInterfaces({
    admin = {},
    client = {},
    publicOptions = {},
    webhooks = {},
} = {}, {
    createConfiguredPropertyModule,
} = {}) {
    const normalized = {
        admin: normalizeOptions(
            admin,
            'administrator',
        ),

        client: normalizeOptions(
            client,
            'customer',
        ),

        publicOptions: normalizeOptions(
            publicOptions,
            'public',
        ),

        webhooks,
    };

    /*
     * Disabled mode does not construct property
     * services or property routers.
     */
    if (!PROPERTY_HTTP_ACTIVATION_ENABLED) {
        return normalized;
    }

    if (
        typeof createConfiguredPropertyModule !==
        'function'
    ) {
        throw new TypeError(
            'Trusted property composition factory required.',
        );
    }

    /*
     * These are authentication assertions, not
     * session resolvers. Actual session resolution
     * remains owned by the central interface router.
     */
    const administratorGuard =
        requireAuthentication('admin');

    const clientGuard =
        requireAuthentication('client');

    const property = createConfiguredPropertyModule({
        administratorSessionMiddleware:
            administratorGuard,

        clientSessionMiddleware:
            clientGuard,
    });

    const administratorRouter =
        extractProtectedRouter(
            property.administratorHandlers,
            administratorGuard,
            'administrator',
        );

    const clientRouter =
        extractProtectedRouter(
            property.clientHandlers,
            clientGuard,
            'customer',
        );

    return {
        admin: appendPropertyModule(
            normalized.admin,
            'admin',
            administratorRouter,
        ),

        client: appendPropertyModule(
            normalized.client,
            'client',
            clientRouter,
        ),

        publicOptions: appendPropertyModule(
            normalized.publicOptions,
            'public',
            property.publicRouter,
        ),

        webhooks: normalized.webhooks,
    };
}

export const PROPERTY_REGISTRATION_CAPABILITIES =
    Object.freeze({
        centralRegistrationImplemented: true,

        publicInterface: true,
        clientInterface: true,
        administratorInterface: true,

        duplicateRegistrationRejected: true,
        centralSessionResolutionRequired: true,
        centralAuthenticationRequired: true,
        centralCsrfRequired: true,

        webhookRegistration: false,
        runtimeVerified: false,
        activationReady: false,

        httpActivationEnabled:
            PROPERTY_HTTP_ACTIVATION_ENABLED,
    });
