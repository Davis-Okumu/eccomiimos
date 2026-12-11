import {
    assertPlainRecord,
    assertProviderName,
    assertCommunicationChannel,
} from './communications.policy.js';

export function createCommunicationProviderRegistry() {
    const providers = new Map();
    const defaults = new Map();

    let sealed = false;

    function key(channel, name) {
        return `${channel}:${name}`;
    }

    function register(provider, { isDefault = false } = {}) {
        if (sealed) {
            throw new Error('Communication provider registry is sealed.');
        }

        assertPlainRecord(provider, [
            'name',
            'channel',
            'capabilities',
            'send',
        ]);

        const channel = assertCommunicationChannel(provider.channel);
        const name = assertProviderName(provider.name);

        assertPlainRecord(provider.capabilities, [
            'supportsIdempotency',
            'supportsWebhooks',
        ]);

        if (
            typeof provider.send !== 'function' ||
            typeof isDefault !== 'boolean' ||
            typeof provider.capabilities.supportsIdempotency !== 'boolean' ||
            typeof provider.capabilities.supportsWebhooks !== 'boolean'
        ) {
            throw new TypeError('Invalid communication provider contract.');
        }

        const providerKey = key(channel, name);

        if (providers.has(providerKey)) {
            throw new Error('Communication provider already registered.');
        }

        if (isDefault && defaults.has(channel)) {
            throw new Error('Default provider already registered.');
        }

        const registered = Object.freeze({
            name,
            channel,
            capabilities: Object.freeze({
                supportsIdempotency:
                    provider.capabilities.supportsIdempotency,
                supportsWebhooks:
                    provider.capabilities.supportsWebhooks,
            }),
            send: provider.send,
        });

        providers.set(providerKey, registered);

        if (isDefault) {
            defaults.set(channel, name);
        }

        return registered;
    }

    function resolve(channel, name = undefined) {
        assertCommunicationChannel(channel);

        if (!sealed) {
            throw new Error('Communication provider registry is not sealed.');
        }

        const selected = name === undefined
            ? defaults.get(channel)
            : assertProviderName(name);

        if (!selected) {
            throw new Error('No communication provider configured.');
        }

        const provider = providers.get(key(channel, selected));

        if (!provider) {
            throw new Error('Communication provider unavailable.');
        }

        return provider;
    }

    function seal() {
        sealed = true;
    }

    function getState() {
        return Object.freeze({
            sealed,
            providerCount: providers.size,
            providers: Object.freeze(
                [...providers.values()].map((provider) =>
                    Object.freeze({
                        name: provider.name,
                        channel: provider.channel,
                        capabilities: provider.capabilities,
                        isDefault:
                            defaults.get(provider.channel) === provider.name,
                    }),
                ),
            ),
        });
    }

    return Object.freeze({
        register,
        resolve,
        seal,
        getState,
    });
}
