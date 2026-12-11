import {
    resolveCommunicationProviderOptions,
    assertIndependentFingerprintSecret,
    createRuntimeReadiness,
    assertCommunicationExecutionReady,
} from './communications-runtime.policy.js';

export function createCommunicationRuntimeApplication({
    configuration,
    environment = process.env,
    createProviderDirectory,
    createBatchApplication,
    createPersistentFingerprint,
    readFingerprintSecret,
}) {
    const factories = [
        createProviderDirectory,
        createBatchApplication,
        createPersistentFingerprint,
        readFingerprintSecret,
    ];

    if (factories.some(factory => typeof factory !== 'function')) {
        throw new TypeError('Incomplete communication dependencies.');
    }

    const options = resolveCommunicationProviderOptions({
        configuration,
        environment,
    });

    const providerDirectory = createProviderDirectory(options);

    if (
        !providerDirectory ||
        typeof providerDirectory.inspect !== 'function' ||
        typeof providerDirectory.resolve !== 'function'
    ) {
        throw new TypeError('Invalid provider directory.');
    }

    const configured = options.email !== null ||
        options.sms !== null;

    let batch = null;
    let fingerprint = null;

    function resolveSecret() {
        const secret = readFingerprintSecret(environment);

        return assertIndependentFingerprintSecret(
            secret,
            configuration.security?.encryptionKey,
        );
    }

    if (configured) {
        fingerprint = createPersistentFingerprint({
            secret: resolveSecret(),
        });

        if (
            !fingerprint ||
            typeof fingerprint.verifyConfiguredKey !== 'function'
        ) {
            throw new TypeError(
                'Persistent fingerprint verification unavailable.',
            );
        }

        batch = createBatchApplication({
            resolveSecret,
        });

        if (
            !batch ||
            typeof batch.runBatch !== 'function'
        ) {
            throw new TypeError(
                'Business communication batch unavailable.',
            );
        }
    }

    function getReadiness() {
        return createRuntimeReadiness(options);
    }

    function getState() {
        return Object.freeze({
            configured,
            providerDirectoryConnected: true,
            persistentFingerprintConnected:
                fingerprint !== null,
            businessBatchConnected: batch !== null,
            executionEnabled: false,
        });
    }

    async function runDraftBatch() {
        // Never bypass the existing activation boundaries.
        assertCommunicationExecutionReady();
    }

    async function runDeliveryPass() {
        // Database-backed authorization and dispatch persistence
        // must be connected before a provider can be invoked.
        assertCommunicationExecutionReady();
    }

    async function stopAccepting() {
        if (
            batch &&
            typeof batch.stopAccepting === 'function'
        ) {
            await batch.stopAccepting();
        }
    }

    return Object.freeze({
        getReadiness,
        getState,
        runDraftBatch,
        runDeliveryPass,
        stopAccepting,
    });
}

/**
 * Construct using the existing backend configuration and
 * canonical implementation factories.
 *
 * This operation does not run a migration, connect to a
 * provider, provision a fingerprint identity or deliver messages.
 */
export async function createConfiguredCommunicationRuntime() {
    const [
        environmentModule,
        providersModule,
        fingerprintModule,
        fingerprintPolicyModule,
        batchModule,
    ] = await Promise.all([
        import('../config/env.js'),

        import(
            './delivery/delivery.providers.factory.js'
        ),

        import(
            './security/fingerprint-key.service.js'
        ),

        import(
            './security/fingerprint-key.policy.js'
        ),

        import(
            '../modules/notifications/business-communication-batch.composition.js'
        ),
    ]);

    return createCommunicationRuntimeApplication({
        configuration: environmentModule.config,
        environment: process.env,

        createProviderDirectory:
            providersModule.createConfiguredDeliveryProviders,

        createBatchApplication:
            batchModule.createBusinessCommunicationBatchApplication,

        createPersistentFingerprint:
            fingerprintModule.createPersistentFingerprintService,

        readFingerprintSecret:
            fingerprintPolicyModule.readFingerprintSecret,
    });
}