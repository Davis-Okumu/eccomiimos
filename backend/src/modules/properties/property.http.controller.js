export function assertPropertyFunction(
    value,
    description,
) {
    if (typeof value !== 'function') {
        throw new TypeError(
            `Missing property HTTP dependency: ${description}`,
        );
    }

    return value;
}

export function assertPropertyService(
    service,
    methods,
    description,
) {
    if (!service || typeof service !== 'object') {
        throw new TypeError(
            `Missing property service: ${description}`,
        );
    }

    for (const method of methods) {
        assertPropertyFunction(
            service[method],
            `${description}.${method}`,
        );
    }

    return service;
}

export function propertyController(
    operation,
    { status = 200 } = {},
) {
    assertPropertyFunction(
        operation,
        'controller operation',
    );

    return async function handlePropertyRequest(
        req,
        res,
        next,
    ) {
        try {
            const data = await operation(req);

            return res.status(status).json({
                success: true,
                data,
            });
        } catch (error) {
            return next(error);
        }
    };
}

export function installPrivatePropertyProtection(
    router,
    {
        authenticate,
        requireFullAuthentication,
        requireCsrf,
    } = {},
) {
    assertPropertyFunction(
        authenticate,
        'authentication middleware',
    );

    assertPropertyFunction(
        requireFullAuthentication,
        'full authentication middleware',
    );

    assertPropertyFunction(
        requireCsrf,
        'CSRF middleware',
    );

    router.use((req, res, next) => {
        res.setHeader(
            'Cache-Control',
            'private, no-store',
        );

        next();
    });

    router.use(authenticate);
    router.use(requireFullAuthentication);

    router.use((req, res, next) => {
        if (
            ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
        ) {
            return next();
        }

        return requireCsrf(req, res, next);
    });
}

/*
 * Context must be produced by trusted server middleware.
 * Request bodies and query parameters are never identities.
 */
export function createContextualPropertyController(
    getContext,
    operation,
    options,
) {
    assertPropertyFunction(
        getContext,
        'trusted request context resolver',
    );

    assertPropertyFunction(
        operation,
        'contextual operation',
    );

    return propertyController(async (req) => {
        const context = await getContext(req);

        if (!context || typeof context !== 'object') {
            throw new TypeError(
                'Trusted property context unavailable.',
            );
        }

        return operation(context, req);
    }, options);
}
