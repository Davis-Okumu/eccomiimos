import {
    createInactiveWebhookComposition,
} from '../communications/webhooks/webhook.composition.js';

import { Router } from 'express';

import { config } from '../config/env.js';

import {
    createAdminCommunicationsRouter,
} from '../communications/admin/communications.routes.js';

import {
    createPublicNewsletterRouter,
} from '../communications/newsletter/newsletter.routes.js';

import {
    createAdminAccountConsentRouter,
    createClientAccountConsentRouter,
} from '../communications/consent/consent.routes.js';

import {
    createAdminSuppressionRouter,
} from '../communications/suppressions/suppression.routes.js';

/**
 * Independent application registration gates.
 *
 * Registration does not authorize database mutations,
 * provider delivery, campaign execution or consent changes.
 *
 * Keep every gate closed until runtime verification and
 * explicit operational approval are complete.
 */
export const COMMUNICATIONS_REGISTRATION_ACTIVATION =
    Object.freeze({
        admin: false,
        public: false,
        client: false,
        webhooks: false,
        backgroundProcessing: false,
    });

export const COMMUNICATIONS_REGISTRATION_MANIFEST =
    Object.freeze([
        Object.freeze({
            interface: 'admin',
            module: 'communications',
            path: '/communications',
            authenticationRequired: true,
        }),
        Object.freeze({
            interface: 'public',
            module: 'newsletter',
            path: '/newsletter',
            authenticationRequired: false,
        }),
        Object.freeze({
            interface: 'client',
            module: 'communications',
            path: '/communications',
            authenticationRequired: true,
        }),
        Object.freeze({
            interface: 'webhooks',
            module: 'communications',
            path: '/communications',
            authenticationRequired: false,
            providerAuthenticationRequired: true,
        }),
    ]);

function getTrustedDependencies() {
    const secret = config.security.appSecret;
    const encryptionKey = config.security.encryptionKey;

    if (
        typeof secret !== 'string' ||
        !/^[a-fA-F0-9]{128}$/.test(secret)
    ) {
        throw new TypeError(
            'Invalid communications secret configuration.',
        );
    }

    if (
        typeof encryptionKey !== 'string' ||
        !/^[a-fA-F0-9]{64}$/.test(encryptionKey)
    ) {
        throw new TypeError(
            'Invalid communications encryption configuration.',
        );
    }

    return Object.freeze({
        secret,
        encryptionKey,
    });
}

function unavailable(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');

    return res.status(503).json({
        success: false,
        error: {
            code: 'COMMUNICATIONS_UNAVAILABLE',
            message: 'Communications are currently unavailable.',
        },
    });
}

function createRegistrationBoundary(
    interfaceName,
    createRouter,
) {
    const router = Router();

    if (
        COMMUNICATIONS_REGISTRATION_ACTIVATION[
            interfaceName
        ] !== true
    ) {
        router.use(unavailable);
        return router;
    }

    // Construct business routers only after explicit
    // application-level activation.
    const child = createRouter();

    if (typeof child !== 'function') {
        throw new TypeError(
            'Invalid communications router.',
        );
    }

    router.use(child);

    return router;
}

function createAdministratorCommunicationsModule() {
    return createRegistrationBoundary(
        'admin',
        () => {
            const trusted = getTrustedDependencies();
            const router = Router();

            // Account consent is always bound to the
            // authenticated administrator's own account.
            router.use(
                '/account',
                createAdminAccountConsentRouter({
                    secret: trusted.secret,
                }),
            );

            // This router retains its own administrator,
            // permission and activation requirements.
            router.use(
                '/suppression-management',
                createAdminSuppressionRouter({
                    secret: trusted.secret,
                }),
            );

            router.use(
                createAdminCommunicationsRouter(trusted),
            );

            return router;
        },
    );
}

function createPublicNewsletterModule() {
    return createRegistrationBoundary(
        'public',
        () => createPublicNewsletterRouter(
            getTrustedDependencies(),
        ),
    );
}

function createClientCommunicationsModule() {
    return createRegistrationBoundary(
        'client',
        () => {
            const trusted = getTrustedDependencies();

            return createClientAccountConsentRouter({
                secret: trusted.secret,
            });
        },
    );
}

function createCommunicationsWebhookModule() {
    return createRegistrationBoundary(
        'webhooks',
        () => {
            const registry =
                createInactiveWebhookComposition();

            return registry.createRouter();
        },
    );
}

function createModule(name, router) {
    return Object.freeze({
        name,
        router,
    });
}

function mergeModules(options, builtInModules) {
    if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options)
    ) {
        throw new TypeError(
            'Invalid interface options.',
        );
    }

    const additional = options.modules ?? [];

    if (!Array.isArray(additional)) {
        throw new TypeError(
            'Interface modules must be an array.',
        );
    }

    const reserved = new Set(
        builtInModules.map(entry => entry.name),
    );

    const seen = new Set(reserved);

    for (const entry of additional) {
        if (
            !entry ||
            typeof entry.name !== 'string' ||
            typeof entry.router !== 'function' ||
            seen.has(entry.name)
        ) {
            throw new TypeError(
                'Invalid or duplicate interface module.',
            );
        }

        seen.add(entry.name);
    }

    return {
        ...options,
        modules: [
            ...builtInModules,
            ...additional,
        ],
    };
}

export function registerCommunicationsInterfaces({
    admin = {},
    client = {},
    publicOptions = {},
    webhooks = {},
} = {}) {
    return {
        admin: mergeModules(admin, [
            createModule(
                'communications',
                createAdministratorCommunicationsModule(),
            ),
        ]),

        client: mergeModules(client, [
            createModule(
                'communications',
                createClientCommunicationsModule(),
            ),
        ]),

        publicOptions: mergeModules(publicOptions, [
            createModule(
                'newsletter',
                createPublicNewsletterModule(),
            ),
        ]),

        webhooks: mergeModules(webhooks, [
            createModule(
                'communications',
                createCommunicationsWebhookModule(),
            ),
        ]),
    };
}

export const COMMUNICATIONS_REGISTRATION_CAPABILITIES =
    Object.freeze({
        administratorRegistrationPrepared: true,
        publicNewsletterRegistrationPrepared: true,
        clientConsentRegistrationPrepared: true,
        administratorConsentRegistrationPrepared: true,
        suppressionRegistrationPrepared: true,
        reportingCompositionInherited: true,
        extendedReportingCompositionInherited: true,
        templateMutationCompositionInherited: true,

        trustedConfigurationOnly: true,
        independentInterfaceActivation: true,
        duplicateRegistrationRejected: true,
        existingInterfaceOptionsPreserved: true,
        inactiveBusinessRouterConstructionPrevented: true,

        webhookRegistrationComplete: true,
        backgroundProcessingConnected: false,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });
