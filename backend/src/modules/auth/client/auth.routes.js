import {
    registerCustomerRegistrationRoutes,
} from './registration.routes.js';
import {
    createAuthenticationRouter,
} from '../auth-route.factory.js';

import {
    authenticateClientSession,
} from '../../../middleware/authenticate-client.middleware.js';

import * as auth from './auth.controller.js';
import * as mfa from './mfa.controller.js';
import * as verification from './verification.controller.js';
import * as password from './password.controller.js';
import * as csrf from './csrf.controller.js';

export function createCustomerAuthRouter() {
    const router = createAuthenticationRouter({
        actorType: 'client',

        authenticateSession: authenticateClientSession,

        controllers: {
            auth,
            mfa,
            verification,
            password,
            csrf,
        },
    });

    registerCustomerRegistrationRoutes(router);

    return router;
}

export default createCustomerAuthRouter;