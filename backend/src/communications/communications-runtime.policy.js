import { createHash } from 'node:crypto';

export const COMMUNICATION_RUNTIME_ACTIVATION = Object.freeze({
    databaseRuntimeVerified: false,
    templateRuntimeVerified: false,
    queueExecutionVerified: false,
    dispatchExecutionVerified: false,
    backgroundExecutionEnabled: false,
    externalDeliveryEnabled: false,
});

function requireString(value, label, maximum = 1024) {
    if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        value.length > maximum ||
        /[\r\n\0]/.test(value)
    ) {
        throw new TypeError(`Invalid ${label}.`);
    }

    return value.trim();
}

function requireFlag(value, label) {
    if (typeof value !== 'boolean') {
        throw new TypeError(`Invalid ${label} flag.`);
    }

    return value;
}

function requireTimeout(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1000 ||
        value > 120000
    ) {
        throw new TypeError('Invalid communication request timeout.');
    }

    return value;
}

function accountKey(value, label) {
    const normalized = requireString(value, label, 100);

    if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(normalized)) {
        throw new TypeError(`Invalid ${label}.`);
    }

    return normalized;
}

function emailAddress(value) {
    const result = requireString(value, 'email sender', 254);

    if (
        !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(result)
    ) {
        throw new TypeError('Invalid email sender address.');
    }

    return result;
}

function emailSender(name, address) {
    const fromName = requireString(name, 'email sender name', 120);
    const fromAddress = emailAddress(address);

    if (/[<>"\\]/.test(fromName)) {
        throw new TypeError('Invalid email sender name.');
    }

    return `${fromName} <${fromAddress}>`;
}

export function resolveCommunicationProviderOptions({
    configuration,
    environment = process.env,
}) {
    if (!configuration || typeof configuration !== 'object') {
        throw new TypeError('Central configuration required.');
    }

    const email = configuration.email ?? {};
    const sms = configuration.sms ?? {};

    const emailEnabled = requireFlag(
        email.enabled ?? false,
        'email',
    );

    const smsEnabled = requireFlag(
        sms.enabled ?? false,
        'SMS',
    );

    const timeoutMs = requireTimeout(
        configuration.communications?.requestTimeoutMs ?? 10000,
    );

    let emailOptions = null;
    let smsOptions = null;

    if (emailEnabled) {
        if (email.provider !== 'resend') {
            throw new Error('Unsupported configured email provider.');
        }

        emailOptions = Object.freeze({
            apiKey: requireString(
                email.resend?.apiKey,
                'Resend credential',
            ),

            from: emailSender(
                email.fromName,
                email.fromAddress,
            ),

            timeoutMs,

            accountKey: accountKey(
                environment.COMMUNICATION_EMAIL_ACCOUNT_KEY,
                'email provider account identity',
            ),
        });
    }

    if (smsEnabled) {
        if (sms.provider !== 'africastalking') {
            throw new Error('Unsupported configured SMS provider.');
        }

        const provider = sms.africasTalking ?? {};

        if (!['sandbox', 'production'].includes(provider.environment)) {
            throw new Error('Invalid SMS provider environment.');
        }

        smsOptions = Object.freeze({
            apiKey: requireString(
                provider.apiKey,
                'SMS provider credential',
            ),

            username: requireString(
                provider.username,
                'SMS provider username',
                100,
            ),

            senderId: provider.senderId
                ? requireString(
                    provider.senderId,
                    'SMS sender identity',
                    100,
                )
                : undefined,

            sandbox: provider.environment === 'sandbox',

            timeoutMs,

            accountKey: accountKey(
                environment.COMMUNICATION_SMS_ACCOUNT_KEY,
                'SMS provider account identity',
            ),
        });
    }

    return Object.freeze({
        email: emailOptions,
        sms: smsOptions,
    });
}

export function assertIndependentFingerprintSecret(
    secret,
    encryptionKey,
) {
    if (
        typeof secret !== 'string' ||
        !/^[a-fA-F0-9]{128}$/.test(secret) ||
        /^([a-fA-F0-9])\1{127}$/i.test(secret)
    ) {
        throw new TypeError('Invalid fingerprint secret.');
    }

    const normalized = secret.toLowerCase();

    if (
        typeof encryptionKey === 'string' &&
        encryptionKey.trim().length > 0 &&
        normalized === encryptionKey.trim().toLowerCase()
    ) {
        throw new Error('Communication security keys must be independent.');
    }

    return normalized;
}

export function createProviderAccountScope({
    channel,
    provider,
    accountKey: key,
    environment,
}) {
    if (!['email', 'sms'].includes(channel)) {
        throw new TypeError('Unsupported delivery channel.');
    }

    const identity = [
        channel,
        requireString(provider, 'provider', 100),
        accountKey(key, 'provider account identity'),
        requireString(environment, 'provider environment', 100),
    ];

    return createHash('sha256')
        .update(JSON.stringify(identity))
        .digest('hex');
}

export function createRuntimeReadiness(options) {
    return Object.freeze({
        providers: Object.freeze({
            email: Object.freeze({
                configured: options.email !== null,
                provider: options.email ? 'resend' : null,
                deliveryAvailable: false,
            }),

            sms: Object.freeze({
                configured: options.sms !== null,
                provider: options.sms ? 'africastalking' : null,
                environment: options.sms
                    ? options.sms.sandbox
                        ? 'sandbox'
                        : 'production'
                    : null,
                deliveryAvailable: false,
            }),
        }),

        databaseRuntimeVerified: false,
        automaticQueueingEnabled: false,
        providerExecutionEnabled: false,
        externalDeliveryEnabled: false,
        backgroundExecutionEnabled: false,

        blockers: Object.freeze([
            'database_runtime_verification',
            'persistent_fingerprint_identity_verification',
            'seeded_template_compatibility',
            'trusted_queue_authorization',
            'authenticated_dispatch_persistence',
            'background_lifecycle_activation',
        ]),
    });
}

export function assertCommunicationExecutionReady() {
    throw new Error(
        'Communication execution remains locked pending deployment verification.',
    );
}