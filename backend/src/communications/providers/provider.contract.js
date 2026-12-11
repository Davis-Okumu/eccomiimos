import {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_PROVIDER_RESULT,
    COMMUNICATION_FAILURE_CODE,
    COMMUNICATION_LIMITS,
    COMMUNICATION_TEMPLATE_TYPE,
} from '../communications.constants.js';

import {
    assertPlainRecord,
    assertProviderName,
    assertCommunicationChannel,
    assertCommunicationPublicId,
    assertCommunicationMessageType,
    assertCommunicationFailureCode,
    normalizeCommunicationRecipient,
    assertCommunicationSubject,
    assertCommunicationBody,
} from '../communications.policy.js';

import {
    escapeCommunicationHtml,
} from '../rendering/template.renderer.js';

export function normalizeProviderMessage(value, expectedChannel) {
    assertPlainRecord(value, [
        'publicId',
        'channel',
        'messageType',
        'recipient',
        'subject',
        'text',
    ]);

    const channel = assertCommunicationChannel(value.channel);

    if (channel !== expectedChannel) {
        throw new TypeError('Provider channel mismatch.');
    }

    const messageType = assertCommunicationMessageType(
        value.messageType,
    );

    if (messageType === COMMUNICATION_TEMPLATE_TYPE.AUTHENTICATION) {
        throw new TypeError(
            'Authentication messages require the dedicated delivery service.',
        );
    }

    const recipient = normalizeCommunicationRecipient(
        channel,
        value.recipient,
    );

    const text = assertCommunicationBody(channel, value.text);

    const subject =
        value.subject === null || value.subject === undefined
            ? null
            : assertCommunicationSubject(value.subject);

    if (channel === COMMUNICATION_CHANNEL.EMAIL && subject === null) {
        throw new TypeError('Email messages require a subject.');
    }

    if (channel === COMMUNICATION_CHANNEL.SMS && subject !== null) {
        throw new TypeError('SMS messages cannot contain a subject.');
    }

    const html = channel === COMMUNICATION_CHANNEL.EMAIL
        ? `<div>${escapeCommunicationHtml(text)
            .replace(/\r\n|\r|\n/g, '<br>')}</div>`
        : null;

    return Object.freeze({
        publicId: assertCommunicationPublicId(value.publicId),
        channel,
        messageType,
        recipient,
        subject,
        text,
        html,
        idempotencyKey: value.publicId,
    });
}

export function normalizeProviderResult(value) {
    assertPlainRecord(value, [
        'status',
        'providerMessageId',
        'failureCode',
        'retryable',
    ]);

    const status = value.status;

    if (!Object.values(COMMUNICATION_PROVIDER_RESULT).includes(status)) {
        throw new TypeError('Invalid provider outcome.');
    }

    const providerMessageId = value.providerMessageId ?? null;

    if (
        providerMessageId !== null &&
        (
            typeof providerMessageId !== 'string' ||
            providerMessageId.length === 0 ||
            providerMessageId.length >
                COMMUNICATION_LIMITS.providerMessageIdLength ||
            /[\u0000-\u0020\u007f]/.test(providerMessageId)
        )
    ) {
        throw new TypeError('Invalid provider message identifier.');
    }

    const successful = [
        COMMUNICATION_PROVIDER_RESULT.ACCEPTED,
        COMMUNICATION_PROVIDER_RESULT.DELIVERED,
    ].includes(status);

    if (typeof value.retryable !== 'boolean') {
        throw new TypeError('Invalid provider retry indication.');
    }

    if (successful) {
        if (
            providerMessageId === null ||
            value.failureCode != null ||
            value.retryable
        ) {
            throw new TypeError('Inconsistent successful provider result.');
        }
    } else {
        assertCommunicationFailureCode(value.failureCode);
    }

    if (
        status === COMMUNICATION_PROVIDER_RESULT.UNKNOWN &&
        value.retryable
    ) {
        throw new TypeError('Unknown outcomes cannot be retried automatically.');
    }

    return Object.freeze({
        status,
        providerMessageId,
        failureCode: value.failureCode ?? null,
        retryable: value.retryable,
    });
}

export function createUnknownProviderResult() {
    return Object.freeze({
        status: COMMUNICATION_PROVIDER_RESULT.UNKNOWN,
        providerMessageId: null,
        failureCode:
            COMMUNICATION_FAILURE_CODE.PROVIDER_OUTCOME_UNKNOWN,
        retryable: false,
    });
}

export function createCommunicationProvider({
    name,
    channel,
    transport,
    supportsIdempotency = false,
    supportsWebhooks = false,
}) {
    assertProviderName(name);
    assertCommunicationChannel(channel);

    if (typeof transport !== 'function') {
        throw new TypeError('Provider transport must be a function.');
    }

    if (
        typeof supportsIdempotency !== 'boolean' ||
        typeof supportsWebhooks !== 'boolean'
    ) {
        throw new TypeError('Invalid provider capabilities.');
    }

    const capabilities = Object.freeze({
        supportsIdempotency,
        supportsWebhooks,
    });

    async function send() {
        // Intentionally fail closed until delivery, consent,
        // suppression, lease and reconciliation integration is ready.
        throw new Error('Communication provider activation is locked.');
    }

    return Object.freeze({
        name,
        channel,
        capabilities,
        send,
    });
}
