import { Router } from 'express';

import {
    createCommunicationWebhookRouter,
} from './webhook.routes.js';

export const WEBHOOK_COMPOSITION_ACTIVATION =
    Object.freeze({
        httpEnabled: false,
        providerRegistrationEnabled: false,
        processingEnabled: false,
    });

const PROVIDER_NAME_PATTERN =
    /^[a-z][a-z0-9_-]{0,63}$/;

const CHANNELS = Object.freeze([
    'email',
    'sms',
]);

const MAXIMUM_PROVIDER_ROUTES = 32;

function assertPlainRecord(value, allowedKeys) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError(
            'Invalid webhook composition record.',
        );
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid webhook composition prototype.',
        );
    }

    const allowed = new Set(allowedKeys);

    for (const key of Reflect.ownKeys(value)) {
        if (
            typeof key !== 'string' ||
            !allowed.has(key)
        ) {
            throw new TypeError(
                'Unexpected webhook composition field.',
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(value, key);

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                'Webhook composition accessors are prohibited.',
            );
        }
    }
}

function normalizeProviderName(value) {
    if (
        typeof value !== 'string' ||
        !PROVIDER_NAME_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid webhook provider name.',
        );
    }

    return value;
}

function normalizeChannel(value) {
    if (!CHANNELS.includes(value)) {
        throw new TypeError(
            'Unsupported webhook communication channel.',
        );
    }

    return value;
}

function normalizeRegistration(input) {
    assertPlainRecord(input, [
        'provider',
        'channel',
        'controller',
    ]);

    const provider =
        normalizeProviderName(input.provider);

    const channel =
        normalizeChannel(input.channel);

    const controller = input.controller;

    if (
        !controller ||
        typeof controller.receiveWebhook !== 'function'
    ) {
        throw new TypeError(
            'Trusted webhook controller required.',
        );
    }

    const receiveWebhook =
        controller.receiveWebhook.bind(controller);

    return Object.freeze({
        provider,
        channel,

        mountPath: `/${channel}/${provider}`,

        controller: Object.freeze({
            receiveWebhook,
        }),
    });
}

function unavailable(req, res) {
    res.setHeader(
        'Cache-Control',
        'no-store, private, max-age=0',
    );

    res.setHeader(
        'Referrer-Policy',
        'no-referrer',
    );

    return res.status(503).json({
        success: false,
        error: {
            code: 'COMMUNICATION_WEBHOOK_UNAVAILABLE',
            message:
                'Communication webhook service is unavailable.',
        },
    });
}

/**
 * Construct a private registry for trusted startup code.
 *
 * Registration must never be driven by HTTP request bodies,
 * query parameters, route parameters or provider headers.
 */
export function createWebhookCompositionRegistry() {
    const registrations = new Map();

    let sealed = false;

    function register(input) {
        if (
            WEBHOOK_COMPOSITION_ACTIVATION
                .providerRegistrationEnabled !== true
        ) {
            throw new Error(
                'Webhook provider registration is disabled.',
            );
        }

        if (sealed) {
            throw new Error(
                'Webhook composition registry is sealed.',
            );
        }

        if (
            registrations.size >=
            MAXIMUM_PROVIDER_ROUTES
        ) {
            throw new Error(
                'Webhook registration capacity exceeded.',
            );
        }

        const registration =
            normalizeRegistration(input);

        const key =
            `${registration.channel}:${registration.provider}`;

        if (registrations.has(key)) {
            throw new Error(
                'Duplicate webhook provider registration.',
            );
        }

        registrations.set(key, registration);

        return Object.freeze({
            provider: registration.provider,
            channel: registration.channel,
            mountPath: registration.mountPath,
        });
    }

    function seal() {
        sealed = true;

        return getState();
    }

    function getState() {
        return Object.freeze({
            sealed,
            registeredProviderCount:
                registrations.size,

            registrationEnabled:
                WEBHOOK_COMPOSITION_ACTIVATION
                    .providerRegistrationEnabled,

            httpEnabled:
                WEBHOOK_COMPOSITION_ACTIVATION
                    .httpEnabled,

            processingEnabled:
                WEBHOOK_COMPOSITION_ACTIVATION
                    .processingEnabled,

            runtimeVerified: false,
            deliveryAuthorized: false,
        });
    }

    function listRoutes() {
        return Object.freeze(
            [...registrations.values()].map(
                registration => Object.freeze({
                    provider: registration.provider,
                    channel: registration.channel,
                    mountPath: registration.mountPath,
                }),
            ),
        );
    }

    function createRouter() {
        if (!sealed) {
            throw new Error(
                'Webhook composition registry must be sealed.',
            );
        }

        const router = Router();

        if (
            WEBHOOK_COMPOSITION_ACTIVATION.httpEnabled !== true ||
            WEBHOOK_COMPOSITION_ACTIVATION.processingEnabled !== true ||
            WEBHOOK_COMPOSITION_ACTIVATION.providerRegistrationEnabled !== true
        ) {
            router.use(unavailable);

            return router;
        }

        if (registrations.size === 0) {
            throw new Error(
                'No trusted webhook providers registered.',
            );
        }

        for (const registration of registrations.values()) {
            router.use(
                registration.mountPath,
                createCommunicationWebhookRouter({
                    controller: registration.controller,
                }),
            );
        }

        return router;
    }

    return Object.freeze({
        register,
        seal,
        getState,
        listRoutes,
        createRouter,
    });
}

/**
 * Safe default composition.
 *
 * No provider controller is constructed and no provider
 * is registered while activation remains disabled.
 */
export function createInactiveWebhookComposition() {
    const registry =
        createWebhookCompositionRegistry();

    registry.seal();

    return registry;
}

export const WEBHOOK_COMPOSITION_CAPABILITIES =
    Object.freeze({
        trustedStartupRegistrationOnly: true,
        explicitProviderIdentityRequired: true,
        explicitChannelRequired: true,
        duplicateProviderRejected: true,
        boundedRegistrationInventory: true,
        immutablePublicRouteManifest: true,
        sealedRegistryRequired: true,

        existingRawBodyParserPreserved: true,
        existingWebhookActivationGuardPreserved: true,
        providerControllersExposedInManifest: false,
        requestControlledProviderRegistration: false,
        providerFallbackAllowed: false,

        concreteProviderAdaptersConnected: false,
        centralRegistrationComplete: true,
        backgroundProcessingConnected: false,

        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });
