import {
    createAuthenticationRouter,
} from '../auth-route.factory.js';

import {
    authenticateAdminSession,
} from '../../../middleware/authenticate-admin.middleware.js';

import * as auth from './auth.controller.js';
import * as mfa from './mfa.controller.js';
import * as verification from './verification.controller.js';
import * as password from './password.controller.js';
import * as csrf from './csrf.controller.js';

export function createAdministratorAuthRouter() {
    return createAuthenticationRouter({
        actorType: 'admin',

        authenticateSession: authenticateAdminSession,

        controllers: {
            auth,
            mfa,
            verification,
            password,
            csrf,
        },
    });
}

export default createAdministratorAuthRouter;