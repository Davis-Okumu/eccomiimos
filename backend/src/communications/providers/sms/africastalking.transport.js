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

const PRODUCTION_ENDPOINT =
    'https://api.africastalking.com/version1/messaging';

const SANDBOX_ENDPOINT =
    'https://api.sandbox.africastalking.com/version1/messaging';

function assertUsername(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_.-]{1,100}$/.test(value)
    ) {
        throw new TypeError(
            'Invalid SMS provider username.',
        );
    }

    return value;
}

function assertSenderId(value) {
    if (
        value !== null &&
        (
            typeof value !== 'string' ||
            !/^[A-Za-z0-9 ]{1,11}$/.test(value)
        )
    ) {
        throw new TypeError(
            'Invalid SMS sender identifier.',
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

export function createAfricasTalkingTransport({
    apiKey,
    username,
    senderId = null,
    sandbox = true,
    timeoutMs = 15000,
}) {
    const credential =
        assertProviderSecret(apiKey);

    const account =
        assertUsername(username);

    const sender =
        assertSenderId(senderId);

    const timeout =
        normalizeProviderTimeout(timeoutMs);

    if (typeof sandbox !== 'boolean') {
        throw new TypeError(
            'Invalid SMS environment.',
        );
    }

    if (
        sandbox !== (account === 'sandbox')
    ) {
        throw new TypeError(
            'SMS account and environment mismatch.',
        );
    }

    const endpoint = sandbox
        ? SANDBOX_ENDPOINT
        : PRODUCTION_ENDPOINT;

    const recordEvidence =
        createTransportEvidenceRecorder({
            channel: 'sms',
            providerName: 'africastalking',
        });

    async function send(
        message,
        {
            signal,
        } = {},
    ) {
        assertDeliveryActivationAllowed();

        const normalized =
            normalizeProviderMessage(
                message,
                'sms',
            );

        if (
            !/^\+[1-9][0-9]{7,14}$/.test(
                normalized.recipient,
            )
        ) {
            throw new TypeError(
                'Invalid SMS destination.',
            );
        }

        const body = new URLSearchParams({
            username: account,
            to: normalized.recipient,
            message: normalized.text,
        });

        if (sender !== null) {
            body.set('from', sender);
        }

        const response =
            await requestProviderJson({
                endpoint,

                headers: {
                    apiKey: credential,

                    Accept:
                        'application/json',

                    'Content-Type':
                        'application/x-www-form-urlencoded',
                },

                body: body.toString(),
                timeoutMs: timeout,
                signal,
            });

        if (
            !response.received ||
            !response.ok
        ) {
            return createUnknownProviderResult();
        }

        const recipients =
            response.data
                ?.SMSMessageData
                ?.Recipients;

        if (
            !Array.isArray(recipients) ||
            recipients.length !== 1
        ) {
            return createUnknownProviderResult();
        }

        const recipient = recipients[0];

        if (
            recipient?.number !==
                normalized.recipient ||

            recipient.status !== 'Success' ||

            Number(recipient.statusCode) !== 101 ||

            !isProviderMessageId(
                recipient.messageId,
            )
        ) {
            return createUnknownProviderResult();
        }

        /*
         * SMS acceptance does not establish delivery.
         *
         * This adapter does not claim that the provider
         * supports request idempotency.
         */
        return Object.freeze({
            status: 'accepted',
            providerMessageId:
                recipient.messageId,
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
                identity.channel !== 'sms' ||
                identity.providerName !== 'africastalking'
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
