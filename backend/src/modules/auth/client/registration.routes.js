import {
    requireTrustedOrigin,
} from '../../../middleware/origin.middleware.js';

import {
    createRateLimiter,
} from '../../../middleware/rate-limit.middleware.js';

import {
    requireJson,
} from '../../../middleware/content-type.middleware.js';

import {
    validateRequest,
} from '../../../middleware/validate-request.middleware.js';

import {
    asyncHandler,
} from '../../../middleware/async-handler.js';

import {
    sendSuccess,
    sendAccepted,
} from '../../../utils/response.utils.js';

import {
    preventAuthenticationCaching,
} from '../auth-http-session.utils.js';

import {
    registrationSchema,
} from './auth.validation.js';

import {
    getRegistrationPolicy,
    registerCustomerAccount,
} from './registration.service.js';

export function registerCustomerRegistrationRoutes(
    router,
) {
    if (
        typeof router?.get !== 'function' ||
        typeof router?.post !== 'function'
    ) {
        throw new TypeError(
            'Customer authentication router required.',
        );
    }

    const limiter = createRateLimiter({
        windowMs: 15 * 60 * 1000,
        limit: 5,
    });

    router.get(
        '/registration-policy',
        (req, res) => {
            preventAuthenticationCaching(res);

            return sendSuccess(
                res,
                getRegistrationPolicy(),
            );
        },
    );

    router.post(
        '/register',

        requireTrustedOrigin('client'),
        limiter,
        requireJson,

        validateRequest({
            body: registrationSchema,
        }),

        asyncHandler(async (req, res) => {
            preventAuthenticationCaching(res);

            const result =
                await registerCustomerAccount({
                    input: req.validated.body,
                    requestId: req.id ?? null,
                    ipAddress: req.ip ?? null,
                });

            /*
             * No credentials, internal IDs, session cookies
             * or account-existence indicators are returned.
             */
            return sendAccepted(res, result);
        }),
    );

    return router;
}