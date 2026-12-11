import {
    createConfiguredPropertyModule,
} from '../modules/properties/property.composition.js';

import {
    registerMvpInterfaces,
} from './mvp.registration.js';

import {
    registerCommunicationsInterfaces,
} from './communications.registration.js';

import {
    registerPropertyInterfaces,
    PROPERTY_HTTP_ACTIVATION_ENABLED,
} from './property.registration.js';

import { Router } from 'express';

import {
    createAdminRouter,
} from './admin.routes.js';

import {
    createClientRouter,
} from './client.routes.js';

import {
    createPublicRouter,
} from './public.routes.js';

import {
    createWebhookRouter,
} from './webhook.routes.js';

import {
    requireApplicationReady,
} from '../middleware/readiness.middleware.js';

export function createApiRouter({
    admin = {},
    client = {},
    public: publicOptions = {},
    webhooks = {},
} = {}) {
    const router = Router();

    router.use(requireApplicationReady);

    const communicationsRegistered =
        registerCommunicationsInterfaces({
            admin,
            client,
            publicOptions,
            webhooks,
        });

    const mvpRegistered = registerMvpInterfaces(
        communicationsRegistered,
    );

    const registered = registerPropertyInterfaces(
        mvpRegistered,
        {
            createConfiguredPropertyModule,
        },
    );

    /*
     * Activation requires a separately verified
     * startup composition change. Never expose
     * an incompletely initialized property module.
     */
    if (PROPERTY_HTTP_ACTIVATION_ENABLED) {
        throw new Error(
            'Property HTTP activation requires verified startup composition.',
        );
    }

    router.use(
        '/public',
        createPublicRouter(registered.publicOptions),
    );

    router.use(
        '/admin',
        createAdminRouter(registered.admin),
    );

    router.use(
        '/client',
        createClientRouter(registered.client),
    );

    router.use(
        '/webhooks',
        createWebhookRouter(registered.webhooks),
    );

    return router;
}

