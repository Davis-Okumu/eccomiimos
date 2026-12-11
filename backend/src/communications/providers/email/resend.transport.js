import {
    normalizeProviderMessage,
    createUnknownProviderResult,
} from '../provider.contract.js';

import {
    requestProviderJson,
    assertProviderSecret,
    normalizeProviderTimeout,
} from '../provider.http.js';

import {
    assertDeliveryActivationAllowed,
} from '../../delivery/delivery.policy.js';

import {
    createTransportEvidenceRecorder,
} from '../provider.evidence.js';

const ENDPOINT =
    'https://api.resend.com/emails';

function assertSender(value) {
    if (
        typeof value !== 'string' ||
        value.length > 320 ||
        /[\r\n\0]/.test(value) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ) {
        throw new TypeError(
            'Invalid Resend sender address.',
        );
    }

    return value;
}

function assertIdempotencyKey(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_.:-]{1,256}$/.test(value)
    ) {
        throw new TypeError(
            'Invalid email idempotency key.',
        );
    }

    return value;
}

function isProviderMessageId(value) {
    return (
        typeof value === 'string' &&
        /^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,190}$/.test(
            value,
        )
    );
}

export function createResendTransport({
    apiKey,
    from,
    timeoutMs = 15000,
}) {
    const credential =
        assertProviderSecret(apiKey);

    const sender = assertSender(from);

    const timeout =
        normalizeProviderTimeout(timeoutMs);

    const recordEvidence =
        createTransportEvidenceRecorder({
            channel: 'email',
            providerName: 'resend',
        });

    async function send(
        message,
        {
            idempotencyKey,
            signal,
        } = {},
    ) {
        assertDeliveryActivationAllowed();

        const normalized =
            normalizeProviderMessage(
                message,
                'email',
            );

        const key =
            assertIdempotencyKey(
                idempotencyKey,
            );

        const response =
            await requestProviderJson({
                endpoint: ENDPOINT,

                headers: {
                    Authorization:
                        `Bearer ${credential}`,

                    'Content-Type':
                        'application/json',

                    Accept:
                        'application/json',

                    'Idempotency-Key':
                        key,
                },

                body: JSON.stringify({
                    from: sender,
                    to: [normalized.recipient],
                    subject: normalized.subject,
                    text: normalized.text,
                }),

                timeoutMs: timeout,
                signal,
            });

        if (
            !response.received ||
            !response.ok ||
            !isProviderMessageId(
                response.data?.id,
            )
        ) {
            return createUnknownProviderResult();
        }

        /*
         * Resend acceptance is not proof of delivery.
         */
        return Object.freeze({
            status: 'accepted',
            providerMessageId:
                response.data.id,
            failureCode: null,
            retryable: false,
        });
    }

    /*
     * Preserve the existing callable transport.
     * The additional method produces evidence bound
     * to the dispatch supplied by trusted orchestration.
     */
    Object.defineProperty(send, 'sendWithEvidence', {
        enumerable: false,
        configurable: false,
        writable: false,

        value: async function sendWithEvidence(
            message,
            {
                identity,
                signal,
            },
        ) {
            assertDeliveryActivationAllowed();

            if (
                !identity ||
                identity.channel !== 'email' ||
                identity.providerName !== 'resend'
            ) {
                throw new TypeError(
                    'Transport evidence identity mismatch.',
                );
            }

            const context = Object.freeze({
                channel: identity.channel,
                providerName: identity.providerName,
                providerAccountKey:
                    identity.providerAccountKey,
                dispatchPublicId:
                    identity.dispatchPublicId,
                idempotencyKey:
                    identity.idempotencyKey,
            });

            const original = Object.freeze({
                publicId: message.publicId,
                channel: message.channel,
                messageType: message.messageType,
                recipient: message.recipient,
                subject: message.subject,
                text: message.text,
            });

            const result = await send(
                original,
                {
                    idempotencyKey:
                        context.idempotencyKey,
                    signal,
                },
            );

            return recordEvidence({
                result,
                message: original,
                identity: context,
            });
        },
    });

    return Object.freeze(send);
}
