import {
    createDeliveryProviderBinding,
    createDeliveryProviderDirectory,
} from './delivery.provider.service.js';

import {
    createResendTransport,
} from '../providers/email/resend.transport.js';

import {
    createAfricasTalkingTransport,
} from '../providers/sms/africastalking.transport.js';

/**
 * Credentials must originate from trusted application
 * configuration, never an HTTP request.
 *
 * Construction performs no provider requests.
 */
export function createConfiguredDeliveryProviders({
    email = null,
    sms = null,
} = {}) {
    const directory =
        createDeliveryProviderDirectory();

    if (email !== null) {
        const transport =
            createResendTransport({
                apiKey: email.apiKey,
                from: email.from,
                timeoutMs: email.timeoutMs,
            });

        directory.register(
            createDeliveryProviderBinding({
                channel: 'email',
                name: 'resend',
                accountKey: email.accountKey,
                transport,
                supportsIdempotency: true,
                supportsWebhooks: true,
            }),
        );
    }

    if (sms !== null) {
        const transport =
            createAfricasTalkingTransport({
                apiKey: sms.apiKey,
                username: sms.username,
                senderId: sms.senderId,
                sandbox: sms.sandbox,
                timeoutMs: sms.timeoutMs,
            });

        directory.register(
            createDeliveryProviderBinding({
                channel: 'sms',
                name: 'africastalking',
                accountKey: sms.accountKey,
                transport,
                supportsIdempotency: false,
                supportsWebhooks: true,
            }),
        );
    }

    directory.seal();

    return directory;
}