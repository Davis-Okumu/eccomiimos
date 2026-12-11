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
    let execution = null;
    let initialization = null;
    let stopped = false;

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

    async function initializeExecution() {
        assertCommunicationExecutionReady();

        if (stopped || !configured || !fingerprint) {
            throw new Error(
                'Communication execution unavailable.',
            );
        }

        if (!initialization) {
            initialization = (async () => {
                await fingerprint.verifyConfiguredKey();

                const providers = await import(
                    './delivery/delivery.provider.service.js'
                );

                const instance =
                    await providers.createTrustedBusinessDeliveryRuntime({
                        secret: resolveSecret(),
                        providerDirectory,
                        options,
                    });

                if (stopped) {
                    await instance.stopAccepting();

                    throw new Error(
                        'Communication runtime has stopped.',
                    );
                }

                execution = instance;

                return instance;
            })();
        }

        try {
            return await initialization;
        } catch (error) {
            initialization = null;

            throw error;
        }
    }

    async function runDraftBatch(input = {}) {
        assertCommunicationExecutionReady();

        if (stopped || !batch || !fingerprint) {
            throw new Error(
                'Communication draft runtime unavailable.',
            );
        }

        await fingerprint.verifyConfiguredKey();

        return batch.runBatch(input);
    }

    async function runRecoveryPass(input = {}) {
        assertCommunicationExecutionReady();

        const instance = await initializeExecution();

        return instance.runRecoveryPass(input);
    }

    async function runQueuePass(input = {}) {
        assertCommunicationExecutionReady();

        const instance = await initializeExecution();

        return instance.runQueuePass(input);
    }

    async function runDeliveryPass(input = {}) {
        assertCommunicationExecutionReady();

        const instance = await initializeExecution();

        return instance.runDeliveryPass(input);
    }

    async function stopAccepting() {
        stopped = true;

        if (initialization) {
            await Promise.allSettled([initialization]);
        }

        if (execution) {
            await execution.stopAccepting();
        }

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
        runRecoveryPass,
        runQueuePass,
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