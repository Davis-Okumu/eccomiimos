import {
    COMMUNICATION_DEFAULTS,
    COMMUNICATION_LIMITS,
    COMMUNICATION_ACTIVATION_POLICY,
    COMMUNICATION_CHANNEL,
} from '../communications/communications.constants.js';

import {
    assertPlainRecord,
    assertProviderName,
    assertCommunicationInteger,
} from '../communications/communications.policy.js';

import {
    normalizeCommunicationLocale,
} from '../communications/templates/locale.policy.js';

const BOOLEAN_FIELDS = Object.freeze([
    'enabled',
    'emailEnabled',
    'smsEnabled',
    'inAppEnabled',
    'marketingEnabled',
    'webhooksEnabled',
]);

const CONFIG_FIELDS = Object.freeze([
    ...BOOLEAN_FIELDS,
    'defaultLocale',
    'fallbackLocale',
    'priority',
    'maxAttempts',
    'concurrency',
    'requestTimeoutMs',
    'initialRetryDelayMs',
    'maximumRetryDelayMs',
    'providers',
]);

export function createCommunicationsConfig(overrides = {}) {
    assertPlainRecord(overrides, CONFIG_FIELDS);

    const options = {
        ...COMMUNICATION_DEFAULTS,
        ...overrides,
    };

    for (const field of BOOLEAN_FIELDS) {
        if (typeof options[field] !== 'boolean') {
            throw new TypeError('Invalid communication configuration flag.');
        }
    }

    if (
        !options.enabled &&
        BOOLEAN_FIELDS.slice(1).some((field) => options[field])
    ) {
        throw new Error('Communication subsystem is disabled.');
    }

    if (
        options.enabled &&
        !COMMUNICATION_ACTIVATION_POLICY.deliveryReady
    ) {
        throw new Error('Communication delivery activation is locked.');
    }

    if (
        options.marketingEnabled &&
        !COMMUNICATION_ACTIVATION_POLICY.marketingReady
    ) {
        throw new Error('Marketing communication activation is locked.');
    }

    if (
        options.webhooksEnabled &&
        !COMMUNICATION_ACTIVATION_POLICY.webhookReady
    ) {
        throw new Error('Communication webhook activation is locked.');
    }

    const providers = options.providers ?? {};

    assertPlainRecord(providers, [
        COMMUNICATION_CHANNEL.EMAIL,
        COMMUNICATION_CHANNEL.SMS,
        COMMUNICATION_CHANNEL.IN_APP,
    ]);

    const normalizedProviders = Object.create(null);

    for (const channel of [
        COMMUNICATION_CHANNEL.EMAIL,
        COMMUNICATION_CHANNEL.SMS,
        COMMUNICATION_CHANNEL.IN_APP,
    ]) {
        normalizedProviders[channel] =
            providers[channel] == null
                ? null
                : assertProviderName(providers[channel]);
    }

    for (const [field, channel] of [
        ['emailEnabled', COMMUNICATION_CHANNEL.EMAIL],
        ['smsEnabled', COMMUNICATION_CHANNEL.SMS],
        ['inAppEnabled', COMMUNICATION_CHANNEL.IN_APP],
    ]) {
        if (options[field] && !normalizedProviders[channel]) {
            throw new Error('Enabled communication channel has no provider.');
        }
    }

    const initialRetryDelayMs = assertCommunicationInteger(
        options.initialRetryDelayMs,
        COMMUNICATION_LIMITS.minimumRetryDelayMs,
        COMMUNICATION_LIMITS.maximumRetryDelayMs,
    );

    return Object.freeze({
        enabled: options.enabled,
        emailEnabled: options.emailEnabled,
        smsEnabled: options.smsEnabled,
        inAppEnabled: options.inAppEnabled,
        marketingEnabled: options.marketingEnabled,
        webhooksEnabled: options.webhooksEnabled,

        defaultLocale: normalizeCommunicationLocale(
            options.defaultLocale,
        ),

        fallbackLocale: normalizeCommunicationLocale(
            options.fallbackLocale,
        ),

        priority: assertCommunicationInteger(
            options.priority,
            0,
            COMMUNICATION_LIMITS.priority,
        ),

        maxAttempts: assertCommunicationInteger(
            options.maxAttempts,
            1,
            COMMUNICATION_LIMITS.maxAttempts,
        ),

        concurrency: assertCommunicationInteger(
            options.concurrency,
            1,
            COMMUNICATION_LIMITS.concurrency,
        ),

        requestTimeoutMs: assertCommunicationInteger(
            options.requestTimeoutMs,
            COMMUNICATION_LIMITS.minimumTimeoutMs,
            COMMUNICATION_LIMITS.maximumTimeoutMs,
        ),

        initialRetryDelayMs,

        maximumRetryDelayMs: assertCommunicationInteger(
            options.maximumRetryDelayMs,
            initialRetryDelayMs,
            COMMUNICATION_LIMITS.maximumRetryDelayMs,
        ),

        providers: Object.freeze(normalizedProviders),

        automaticRetryEnabled: false,
        administrativeReplayEnabled: false,
        automaticProviderFailoverEnabled: false,
        authenticationDeliveryIntegrationEnabled: false,
    });
}

export const communicationsConfig = createCommunicationsConfig();
