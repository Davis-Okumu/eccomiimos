import {
    createAdministratorsRouter,
} from '../modules/administrators/administrator.routes.js';

import {
    createAdminClientsRouter,
    createClientProfileRouter,
} from '../modules/clients/client.routes.js';

import {
    createAdminMediaRouter,
} from '../modules/media/media.admin.routes.js';

import {
    createPublicMediaRouter,
} from '../modules/media/media.public.routes.js';

import {
    createConstructionModuleRegistrations,
} from './construction.registration.js';

import {
    createCrmInterfaceModules,
} from './crm.registration.js';

import {
    createTransactionModuleRegistrations,
} from './transaction.registration.js';

import {
    createContentInterfaceModules,
} from './content.registration.js';

import {
    createDashboardInterfaceModules,
} from './dashboard.registration.js';

import {
    validateModuleRegistration,
} from './module-registry.js';

function createTransactionModules() {
    return createTransactionModuleRegistrations();
}

function mergeModules(options, additions, apiInterface) {
    const existing = options.modules ?? [];

    if (!Array.isArray(existing)) {
        throw new TypeError(
            `Invalid ${apiInterface} module collection.`,
        );
    }

    const modules = [...existing];
    const names = new Set();

    for (const module of modules) {
        if (
            !module ||
            typeof module.name !== 'string' ||
            typeof module.router !== 'function'
        ) {
            throw new TypeError('Invalid existing module.');
        }

        if (names.has(module.name)) {
            throw new Error(
                `Duplicate module: ${apiInterface}/${module.name}`,
            );
        }

        names.add(module.name);
    }

    for (const module of additions) {
        if (
            !module ||
            typeof module.name !== 'string' ||
            typeof module.router !== 'function'
        ) {
            throw new TypeError('Invalid MVP module.');
        }

        validateModuleRegistration(
            module.name,
            apiInterface,
        );

        if (names.has(module.name)) {
            throw new Error(
                `Duplicate module: ${apiInterface}/${module.name}`,
            );
        }

        names.add(module.name);
        modules.push(module);
    }

    return {
        ...options,
        modules,
    };
}

export function registerMvpInterfaces({
    admin = {},
    client = {},
    publicOptions = {},
    webhooks = {},
} = {}) {
    const identity = {
        admin: [
            {
                name: 'administrators',
                router: createAdministratorsRouter(),
            },
            {
                name: 'clients',
                router: createAdminClientsRouter(),
            },
            {
                name: 'media',
                router: createAdminMediaRouter(),
            },
        ],

        client: [
            {
                name: 'clients',
                router: createClientProfileRouter(),
            },
        ],

        public: [
            {
                name: 'media',
                router: createPublicMediaRouter(),
            },
        ],
    };

    const groups = [
        identity,
        createConstructionModuleRegistrations(),
        createCrmInterfaceModules(),
        createTransactionModules(),
        createContentInterfaceModules(),
        createDashboardInterfaceModules(),
    ];

    const collect = apiInterface => groups.flatMap(
        group => {
            const modules = group[apiInterface] ?? [];

            if (!Array.isArray(modules)) {
                throw new TypeError(
                    `Invalid registration group: ${apiInterface}`,
                );
            }

            return modules;
        },
    );

    return {
        admin: mergeModules(
            admin,
            collect('admin'),
            'admin',
        ),

        client: mergeModules(
            client,
            collect('client'),
            'client',
        ),

        publicOptions: mergeModules(
            publicOptions,
            collect('public'),
            'public',
        ),

        // Do not activate payment providers or
        // additional external webhook integrations.
        webhooks,
    };
}
