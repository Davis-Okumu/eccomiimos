export const AUDIT_ROUTE_ACTOR = Object.freeze({
    ADMINISTRATOR: 'admin',
    CUSTOMER: 'client',
});

export const AUDIT_ROUTE_ACCESS = Object.freeze({
    READ: 'read',
    MUTATION: 'mutation',
});

export const AUDIT_ROUTE_METHOD = Object.freeze({
    GET: 'get',
    POST: 'post',
    PATCH: 'patch',
});

export const AUDIT_ROUTE_BODY = Object.freeze({
    NONE: 'none',
    JSON: 'json',
    OPTIONAL_EMPTY_JSON: 'optional_empty_json',
});

const permissions = Object.freeze({
    admin: Object.freeze({
        read: Object.freeze({
            resource: 'audit',
            action: 'read',
            accessScope: 'all',
        }),

        mutation: Object.freeze({
            resource: 'audit',
            action: 'manage',
            accessScope: 'all',
        }),
    }),

    client: Object.freeze({
        read: Object.freeze({
            resource: 'clients',
            action: 'read',
            accessScope: 'own',
        }),

        mutation: Object.freeze({
            resource: 'clients',
            action: 'update',
            accessScope: 'own',
        }),
    }),
});

export const AUDIT_ROUTE_POLICY = Object.freeze({
    actors: AUDIT_ROUTE_ACTOR,
    access: AUDIT_ROUTE_ACCESS,
    methods: AUDIT_ROUTE_METHOD,
    body: AUDIT_ROUTE_BODY,

    permissions,

    administratorOperationCount: 22,
    customerOperationCount: 6,
    totalOperationCount: 28,

    readOperationCount: 18,
    mutationOperationCount: 10,

    publicAccessEnabled: false,
    webhookAccessEnabled: false,

    automaticDisposalEnabled: false,

    customerSecurityEventAccessEnabled: false,
    customerRetentionAccessEnabled: false,

    requiresCentralAuthentication: true,
    requiresCentralCsrfProtection: true,
});

export function assertAuditRouteActor(actorType) {
    if (
        actorType !== AUDIT_ROUTE_ACTOR.ADMINISTRATOR &&
        actorType !== AUDIT_ROUTE_ACTOR.CUSTOMER
    ) {
        throw new TypeError(
            'Unsupported audit route actor.',
        );
    }

    return actorType;
}

export function assertAuditRouteAccess(access) {
    if (
        access !== AUDIT_ROUTE_ACCESS.READ &&
        access !== AUDIT_ROUTE_ACCESS.MUTATION
    ) {
        throw new TypeError(
            'Unsupported audit route access.',
        );
    }

    return access;
}

export function assertAuditRouteMethod(method) {
    if (!Object.values(AUDIT_ROUTE_METHOD).includes(method)) {
        throw new TypeError(
            'Unsupported audit route method.',
        );
    }

    return method;
}

export function assertAuditRouteBody(bodyMode) {
    if (!Object.values(AUDIT_ROUTE_BODY).includes(bodyMode)) {
        throw new TypeError(
            'Unsupported audit route body mode.',
        );
    }

    return bodyMode;
}

export function getAuditRoutePermission(
    actorType,
    access,
) {
    assertAuditRouteActor(actorType);
    assertAuditRouteAccess(access);

    return permissions[actorType][access];
}

export function assertAuditRoutePath(path) {
    if (
        typeof path !== 'string' ||
        path.length > 200 ||
        !/^\/(?:[a-z][a-z0-9-]*|:[A-Za-z][A-Za-z0-9]*)(?:\/(?:[a-z][a-z0-9-]*|:[A-Za-z][A-Za-z0-9]*))*$/.test(path)
    ) {
        throw new TypeError(
            'Invalid audit route path.',
        );
    }

    return path;
}

export function assertAuditRouteDefinition(
    actorType,
    definition,
) {
    assertAuditRouteActor(actorType);

    if (
        !definition ||
        typeof definition !== 'object' ||
        Array.isArray(definition)
    ) {
        throw new TypeError(
            'Audit route definition is required.',
        );
    }

    const {
        method,
        path,
        access,
        bodyMode,
        validation,
        controller,
    } = definition;

    assertAuditRouteMethod(method);
    assertAuditRoutePath(path);
    assertAuditRouteAccess(access);
    assertAuditRouteBody(bodyMode);

    if (
        !validation ||
        typeof validation !== 'object' ||
        Array.isArray(validation) ||
        typeof controller !== 'function'
    ) {
        throw new TypeError(
            'Audit route validation and controller are required.',
        );
    }

    const validationSources = Object.keys(validation);

    if (
        validationSources.length === 0 ||
        validationSources.some(
            (source) =>
                !['params', 'query', 'body'].includes(source) ||
                typeof validation[source]?.safeParseAsync !== 'function',
        )
    ) {
        throw new TypeError(
            'Invalid audit route validation descriptor.',
        );
    }

    if (!Object.hasOwn(validation, 'query')) {
        throw new TypeError(
            'Audit route query validation is required.',
        );
    }

    if (
        path.includes(':') &&
        !Object.hasOwn(validation, 'params')
    ) {
        throw new TypeError(
            'Audit route parameter validation is required.',
        );
    }

    if (method === AUDIT_ROUTE_METHOD.GET) {
        if (
            access !== AUDIT_ROUTE_ACCESS.READ ||
            bodyMode !== AUDIT_ROUTE_BODY.NONE ||
            Object.hasOwn(validation, 'body')
        ) {
            throw new TypeError(
                'Invalid audit read route configuration.',
            );
        }
    } else {
        if (
            access !== AUDIT_ROUTE_ACCESS.MUTATION ||
            bodyMode === AUDIT_ROUTE_BODY.NONE ||
            !Object.hasOwn(validation, 'body')
        ) {
            throw new TypeError(
                'Invalid audit mutation route configuration.',
            );
        }
    }

    if (
        bodyMode === AUDIT_ROUTE_BODY.OPTIONAL_EMPTY_JSON &&
        (
            actorType !== AUDIT_ROUTE_ACTOR.CUSTOMER ||
            method !== AUDIT_ROUTE_METHOD.PATCH ||
            path !== '/privacy-requests/:publicId/cancel'
        )
    ) {
        throw new TypeError(
            'Optional empty body is restricted to customer cancellation.',
        );
    }

    if (
        actorType === AUDIT_ROUTE_ACTOR.CUSTOMER &&
        !(
            path === '/logs' ||
            path === '/logs/:publicId' ||
            path === '/privacy-requests' ||
            path === '/privacy-requests/:publicId' ||
            path === '/privacy-requests/:publicId/cancel'
        )
    ) {
        throw new TypeError(
            'Unsupported customer audit route.',
        );
    }

    if (actorType === AUDIT_ROUTE_ACTOR.CUSTOMER) {
        const allowed = (
            method === AUDIT_ROUTE_METHOD.GET &&
            [
                '/logs',
                '/logs/:publicId',
                '/privacy-requests',
                '/privacy-requests/:publicId',
            ].includes(path)
        ) || (
            method === AUDIT_ROUTE_METHOD.POST &&
            path === '/privacy-requests'
        ) || (
            method === AUDIT_ROUTE_METHOD.PATCH &&
            path === '/privacy-requests/:publicId/cancel'
        );

        if (!allowed) {
            throw new TypeError(
                'Unsupported customer audit operation.',
            );
        }
    }

    return Object.freeze({
        method,
        path,
        access,
        bodyMode,
        validation,
        controller,
    });
}
