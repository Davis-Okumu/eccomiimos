import {
    validationErrorFromZod,
} from '../errors/index.js';

const VALID_SOURCES = Object.freeze([
    'body',
    'query',
    'params',
    'headers',
]);

export function validateRequest(schemas) {
    if (!schemas || typeof schemas !== 'object') {
        throw new TypeError('Validation schemas are required.');
    }

    for (const source of Object.keys(schemas)) {
        if (!VALID_SOURCES.includes(source)) {
            throw new TypeError('Unsupported validation source.');
        }
    }

    return async function validationMiddleware(req, res, next) {
        try {
            const validated = Object.create(null);

            for (const [source, schema] of Object.entries(schemas)) {
                const result = await schema.safeParseAsync(
                    req[source],
                );

                if (!result.success) {
                    throw validationErrorFromZod(result.error);
                }

                validated[source] = result.data;
            }

            req.validated = {
                ...req.validated,
                ...validated,
            };

            next();
        } catch (error) {
            next(error);
        }
    };
}
