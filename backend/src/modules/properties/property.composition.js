import {
    PROPERTY_PERMISSION_MAPPINGS,
    assertRegisteredPropertyPermission,
} from './property.permissions.js';

import {
    recordPropertyLifecycleAudit,
} from './property.lifecycle.audit.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    createPropertyAuthorizationBoundary,
} from './property.authorization.js';

import {
    createPropertyAdminService,
} from './property.admin.service.js';

import {
    createPropertyMutationService,
} from './property.mutation.service.js';

import {
    createPropertyFeatureAdminService,
} from './property.feature.service.js';

import {
    createPropertyUnitAdminService,
} from './property.unit.service.js';

import {
    createPropertyMediaAdminService,
} from './property.media.service.js';

import {
    createPropertyCatalogueAdminService,
} from './property.catalogue.admin.service.js';

import {
    createComposedPropertyLifecycleService,
} from './property.lifecycle.composition.js';

import {
    createPropertyEngagementClientService,
    createPropertyEngagementAdminService,
} from './property.engagement.service.js';

import {
    createPublicPropertyRouter,
} from './property.public.routes.js';

import {
    createClientPropertyRouter,
} from './property.client.routes.js';

import {
    createAdminPropertyRouter,
} from './property.admin.routes.js';

const CATALOGUE_KINDS = Object.freeze([
    'property_type',
    'amenity_category',
    'amenity',
]);

function requireFunction(value, label) {
    if (typeof value !== 'function') {
        throw new TypeError(`${label} is required.`);
    }

    return value;
}

function requirePermissionCode(value, label) {
    if (
        typeof value !== 'string' ||
        !/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_]*$/.test(value)
    ) {
        throw new TypeError(
            `Invalid permission mapping: ${label}.`,
        );
    }

    return assertRegisteredPropertyPermission(value);
}

function normalizePermissionMappings(input) {
    const catalogue = Object.create(null);

    for (const kind of CATALOGUE_KINDS) {
        const entry = input?.catalogue?.[kind];

        catalogue[kind] = Object.freeze({
            read: requirePermissionCode(
                entry?.read,
                `${kind}.read`,
            ),
            create: requirePermissionCode(
                entry?.create,
                `${kind}.create`,
            ),
            update: requirePermissionCode(
                entry?.update,
                `${kind}.update`,
            ),
        });
    }

    return Object.freeze({
        catalogue: Object.freeze(catalogue),

        features: Object.freeze({
            readDefinitions: requirePermissionCode(
                input?.features?.readDefinitions,
                'features.readDefinitions',
            ),

            createDefinition: requirePermissionCode(
                input?.features?.createDefinition,
                'features.createDefinition',
            ),
        }),

        engagementReporting: requirePermissionCode(
            input?.engagementReporting,
            'engagementReporting',
        ),
    });
}

/*
 * All dependencies must originate from the trusted
 * application composition layer.
 *
 * This factory does not mount routes, start a server,
 * open a database connection or activate notifications.
 */
export function createPropertyModule({
    administratorSessionMiddleware,
    clientSessionMiddleware,
    administratorCsrfMiddleware,
    clientCsrfMiddleware,
    recordLifecycleAudit,
    permissions,
} = {}) {
    requireFunction(
        administratorSessionMiddleware,
        'Administrator session middleware',
    );

    requireFunction(
        clientSessionMiddleware,
        'Client session middleware',
    );

    requireFunction(
        administratorCsrfMiddleware,
        'Administrator CSRF middleware',
    );

    requireFunction(
        clientCsrfMiddleware,
        'Client CSRF middleware',
    );

    requireFunction(
        recordLifecycleAudit,
        'Transactional lifecycle audit adapter',
    );

    const mappings =
        normalizePermissionMappings(permissions);

    const authorization =
        createPropertyAuthorizationBoundary();

    const {
        authorizeAdministrator,
        authorizeClient,
    } = authorization;

    const adminDependencies = Object.freeze({
        authorizeAdministrator,
    });

    const propertyService =
        createPropertyAdminService(adminDependencies);

    const mutationService =
        createPropertyMutationService(adminDependencies);

    const featureService =
        createPropertyFeatureAdminService({
            ...adminDependencies,
            permissions: mappings.features,
        });

    const unitService =
        createPropertyUnitAdminService(adminDependencies);

    const mediaService =
        createPropertyMediaAdminService(adminDependencies);

    const catalogueService =
        createPropertyCatalogueAdminService({
            ...adminDependencies,
            permissions: mappings.catalogue,
        });

    const lifecycleService =
        createComposedPropertyLifecycleService({
            authorizeAdministrator,
            recordLifecycleAudit,
        });

    const engagementService =
        createPropertyEngagementClientService({
            authorizeClient,
        });

    const engagementReportingService =
        createPropertyEngagementAdminService({
            authorizeAdministrator,
            reportingPermission:
                mappings.engagementReporting,
        });

    /*
     * Session resolution runs before the property
     * router's authentication, MFA and CSRF guards.
     *
     * Keeping the middleware chain explicit prevents
     * the generic authentication assertion from being
     * mistaken for actual session authentication.
     */
    const administratorRouter =
        createAdminPropertyRouter({
            security:
                authorization.createAdministratorSecurity(
                    administratorCsrfMiddleware,
                ),

            getContext:
                authorization.getAdministratorContext,

            propertyService,
            mutationService,
            featureService,
            unitService,
            lifecycleService,
            mediaService,
            catalogueService,
            engagementReportingService,
        });

    const clientRouter =
        createClientPropertyRouter({
            security:
                authorization.createClientSecurity(
                    clientCsrfMiddleware,
                ),

            getContext:
                authorization.getClientContext,

            engagementService,
        });

    const publicRouter =
        createPublicPropertyRouter();

    return Object.freeze({
        publicRouter,

        administratorHandlers: Object.freeze([
            administratorSessionMiddleware,
            administratorRouter,
        ]),

        clientHandlers: Object.freeze([
            clientSessionMiddleware,
            clientRouter,
        ]),
    });
}

export const PROPERTY_COMPOSITION_CAPABILITIES =
    Object.freeze({
        publicInterfacePrepared: true,
        clientInterfacePrepared: true,
        administratorInterfacePrepared: true,

        trustedAuthorizationRequired: true,
        sessionResolutionRequired: true,
        csrfProtectionRequired: true,
        lifecycleAuditRequired: true,
        explicitPermissionMappingsRequired: true,

        centralRegistration: false,
        runtimeVerified: false,
        notificationDeliveryEnabled: false,
        activationReady: false,
    });


/*
 * Construct the property module using the canonical
 * permission registry and existing CSRF implementation.
 *
 * Session resolvers must originate from trusted
 * application startup code.
 */
export function createConfiguredPropertyModule({
    administratorSessionMiddleware,
    clientSessionMiddleware,
} = {}) {
    return createPropertyModule({
        administratorSessionMiddleware,
        clientSessionMiddleware,

        administratorCsrfMiddleware: requireCsrf,
        clientCsrfMiddleware: requireCsrf,

        recordLifecycleAudit:
            recordPropertyLifecycleAudit,

        permissions: PROPERTY_PERMISSION_MAPPINGS,
    });
}
