import {
    createEmailProvider,
} from '../providers/email/email.provider.js';

import {
    createSmsProvider,
} from '../providers/sms/sms.provider.js';

import {
    normalizeProviderMessage,
} from '../providers/provider.contract.js';

import {
    assertDeliveryChannel,
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

import {
    inspectTransportEvidence,
} from '../providers/provider.evidence.js';

import {
    normalizeDeliveryProviderOutcome,
} from './delivery.outcome.service.js';

const registeredProviders = new WeakSet();

/*
 * Transport implementations are retained privately.
 * They are not exposed through provider inspection.
 */
const registeredTransports = new WeakMap();

function assertAccountKey(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(value)
    ) {
        throw new TypeError(
            'Invalid provider account key.',
        );
    }

    return value;
}

export function createDeliveryProviderBinding({
    channel,
    name,
    accountKey,
    transport,
    supportsIdempotency = false,
    supportsWebhooks = false,
}) {
    assertDeliveryChannel(channel);
    assertAccountKey(accountKey);

    const factory = channel === 'email'
        ? createEmailProvider
        : createSmsProvider;

    const provider = factory({
        name,
        transport,
        supportsIdempotency,
        supportsWebhooks,
    });

    const binding = Object.freeze({
        channel,
        name: provider.name,
        accountKey,
        capabilities: provider.capabilities,

        async send() {
            assertDeliveryActivationAllowed();
        },
    });

    registeredProviders.add(binding);

    if (
        typeof transport === 'function' &&
        typeof transport.sendWithEvidence === 'function'
    ) {
        registeredTransports.set(
            binding,
            Object.freeze({
                execute:
                    transport.sendWithEvidence.bind(
                        transport,
                    ),
            }),
        );
    }

    return binding;
}

export function createDeliveryProviderDirectory() {
    const providers = new Map();

    let sealed = false;

    function register(binding) {
        if (sealed) {
            throw new Error(
                'Delivery provider directory is sealed.',
            );
        }

        if (!registeredProviders.has(binding)) {
            throw new TypeError(
                'Factory-created provider binding required.',
            );
        }

        const key = JSON.stringify([
            binding.channel,
            binding.name,
            binding.accountKey,
        ]);

        if (providers.has(key)) {
            throw new Error(
                'Delivery provider account already registered.',
            );
        }

        providers.set(key, binding);
    }

    function seal() {
        sealed = true;
    }

    function resolve({
        channel,
        name,
        accountKey,
    }) {
        if (!sealed) {
            throw new Error(
                'Delivery provider directory is not sealed.',
            );
        }

        assertDeliveryChannel(channel);
        assertAccountKey(accountKey);

        const key = JSON.stringify([
            channel,
            name,
            accountKey,
        ]);

        const provider = providers.get(key);

        if (!provider) {
            throw new Error(
                'Configured delivery provider unavailable.',
            );
        }

        return provider;
    }

    function inspect() {
        return Object.freeze(
            Array.from(providers.values(), (provider) =>
                Object.freeze({
                    channel: provider.channel,
                    name: provider.name,
                    accountKey: provider.accountKey,
                    capabilities: provider.capabilities,
                }),
            ),
        );
    }

    return Object.freeze({
        register,
        seal,
        resolve,
        inspect,
    });
}

export function inspectDeliveryProviderMessage(
    binding,
    message,
) {
    if (!registeredProviders.has(binding)) {
        throw new TypeError(
            'Factory-created provider binding required.',
        );
    }

    normalizeProviderMessage(
        message,
        binding.channel,
    );

    return Object.freeze({
        valid: true,
        channel: binding.channel,
        provider: binding.name,
        providerAccountKey: binding.accountKey,
        dispatchAllowed: false,
    });
}

export async function dispatchThroughDeliveryProvider() {
    assertDeliveryActivationAllowed();
}

export function getDeliveryProviderCapabilities() {
    return Object.freeze({
        existingEmailFactoryIntegration: true,
        existingSmsFactoryIntegration: true,
        providerAccountDirectory: true,
        sealedProviderRegistration: true,
        structuralMessageValidation: true,
        providerTransportAuthenticated: false,
        concreteProviderAdapterConfigured: false,
        providerRequestsEnabled: false,
        runtimeVerified: false,
    });
}

/**
 * Normalize the transport identity before any
 * external request is attempted.
 */
function normalizeRegisteredDispatchIdentity(
    binding,
    identity,
) {
    if (
        !identity ||
        typeof identity !== 'object' ||
        Array.isArray(identity)
    ) {
        throw new TypeError(
            'Delivery dispatch identity required.',
        );
    }

    if (
        identity.channel !== binding.channel ||
        identity.providerName !== binding.name ||
        identity.providerAccountKey !==
            binding.accountKey
    ) {
        throw new Error(
            'Registered provider account mismatch.',
        );
    }

    if (
        typeof identity.dispatchPublicId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            identity.dispatchPublicId,
        )
    ) {
        throw new TypeError(
            'Invalid dispatch public identifier.',
        );
    }

    if (
        typeof identity.idempotencyKey !== 'string' ||
        !/^[A-Za-z0-9_.:-]{1,256}$/.test(
            identity.idempotencyKey,
        )
    ) {
        throw new TypeError(
            'Invalid dispatch idempotency key.',
        );
    }

    return Object.freeze({
        channel: binding.channel,
        providerName: binding.name,
        providerAccountKey: binding.accountKey,

        dispatchPublicId:
            identity.dispatchPublicId,

        idempotencyKey:
            identity.idempotencyKey,
    });
}

/**
 * Private execution primitive.
 *
 * The caller must establish database-backed ownership,
 * message eligibility and committed dispatch commencement
 * before invoking this operation.
 *
 * This function is intentionally not exported until
 * that database-backed execution boundary is connected.
 */
async function executeRegisteredDeliveryTransport({
    binding,
    identity,
    message,
    signal,
}) {
    assertDeliveryActivationAllowed();

    if (!registeredProviders.has(binding)) {
        throw new TypeError(
            'Registered provider binding required.',
        );
    }

    const transport =
        registeredTransports.get(binding);

    if (!transport) {
        throw new Error(
            'Evidence-capable transport unavailable.',
        );
    }

    const context =
        normalizeRegisteredDispatchIdentity(
            binding,
            identity,
        );

    const normalized =
        normalizeProviderMessage(
            message,
            binding.channel,
        );

    /*
     * Provider normalization adds derived properties.
     * Only the six permitted input properties may be
     * forwarded to another strict normalization boundary.
     */
    const original = Object.freeze({
        publicId: normalized.publicId,
        channel: normalized.channel,
        messageType: normalized.messageType,
        recipient: normalized.recipient,
        subject: normalized.subject,
        text: normalized.text,
    });

    if (signal?.aborted) {
        throw new Error(
            'Delivery execution cancelled.',
        );
    }

    /*
     * Exactly one transport invocation.
     * No automatic retries at this boundary.
     */
    const evidence =
        await transport.execute(
            original,
            {
                identity: context,
                signal,
            },
        );

    const inspected =
        inspectTransportEvidence(
            evidence,
            {
                identity: context,
                message: original,
            },
        );

    /*
     * Pass only the structural outcome fields.
     * Evidence metadata is not part of the outcome
     * normalization contract.
     */
    const outcome =
        normalizeDeliveryProviderOutcome({
            status: inspected.status,

            providerMessageId:
                inspected.providerMessageId,

            failureCode:
                inspected.failureCode,

            retryable: false,
        });

    return Object.freeze({
        dispatchPublicId:
            context.dispatchPublicId,

        channel: context.channel,

        providerName:
            context.providerName,

        providerAccountKey:
            context.providerAccountKey,

        outcome,

        reconciliationRequired:
            outcome.status === 'unknown',

        automaticRetryAllowed: false,
    });
}

/**
 * Inspect whether an existing registered provider
 * has an evidence-capable transport implementation.
 *
 * This inspection does not authorize execution.
 */
export function inspectRegisteredTransport(binding) {
    if (!registeredProviders.has(binding)) {
        throw new TypeError(
            'Registered provider binding required.',
        );
    }

    return Object.freeze({
        channel: binding.channel,
        providerName: binding.name,
        providerAccountKey: binding.accountKey,

        evidenceTransportAvailable:
            registeredTransports.has(binding),

        databaseOwnershipRequired: true,
        dispatchCommencementRequired: true,
        automaticRetryAllowed: false,
        executionAuthorized: false,
    });
}

/**
 * Construct the business delivery runtime using the
 * existing private, evidence-capable transport operation.
 *
 * No raw provider transport or credentials are exposed
 * through the returned runtime.
 */
export async function createTrustedBusinessDeliveryRuntime({
    secret,
    providerDirectory,
    options,
}) {
    const module = await import(
        '../../modules/notifications/business-communication-execution.service.js'
    );

    return module.createBusinessExecutionRuntime({
        secret,
        providerDirectory,
        options,

        executeTransport:
            executeRegisteredDeliveryTransport,
    });
}
