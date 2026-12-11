import {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_DEFAULTS,
    COMMUNICATION_LIMITS,
} from '../communications.constants.js';

import {
    assertPlainRecord,
    assertCommunicationPublicId,
    assertCommunicationChannel,
    assertCommunicationMessageType,
    assertCommunicationInteger,
    assertCommunicationSubject,
    assertCommunicationBody,
    assertTemplateCode,
    normalizeCommunicationRecipient,
    normalizeCommunicationDatabaseId,
    normalizeCommunicationDate,
} from '../communications.policy.js';

import {
    normalizeCommunicationLocale,
} from '../templates/locale.policy.js';

import {
    normalizeTemplateVariables,
} from '../templates/template.policy.js';

import {
    isAuthDeliveryType,
} from '../../modules/auth/auth-delivery.constants.js';

export const PROTECTED_MESSAGE_POLICY = Object.freeze({
    envelopeVersion: 1,
    recipientReferencePrefix: 'protected:v1:',
    initialStatus: 'draft',
    maximumLifetimeMs: 30 * 24 * 60 * 60 * 1000,
    maximumEnvelopeBytes: 131072,
    deliveryEnabled: false,
    authenticationDeliverySupported: false,
});

export function assertGeneralMessageType(value) {
    if (value === 'authentication') {
        throw new TypeError(
            'Authentication communication is isolated.',
        );
    }

    assertCommunicationMessageType(value);

    if (isAuthDeliveryType(value)) {
        throw new TypeError(
            'Authentication delivery must use its dedicated subsystem.',
        );
    }

    return value;
}

export function requireMessageTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A caller-owned transaction connection is required.',
        );
    }

    return connection;
}

export function normalizeMessageOwner({
    clientId = null,
    administratorId = null,
} = {}) {
    const normalizedClientId =
        clientId === null
            ? null
            : normalizeCommunicationDatabaseId(clientId);

    const normalizedAdministratorId =
        administratorId === null
            ? null
            : normalizeCommunicationDatabaseId(administratorId);

    if (
        normalizedClientId !== null &&
        normalizedAdministratorId !== null
    ) {
        throw new TypeError(
            'A message cannot have two recipient owners.',
        );
    }

    return Object.freeze({
        clientId: normalizedClientId,
        administratorId: normalizedAdministratorId,
    });
}

export function assertRecipientOwnership(
    channel,
    recipient,
    owner,
) {
    if (channel !== COMMUNICATION_CHANNEL.IN_APP) {
        return;
    }

    const expected =
        owner.clientId !== null
            ? `client:${owner.clientId}`
            : owner.administratorId !== null
                ? `admin:${owner.administratorId}`
                : null;

    if (expected === null || recipient !== expected) {
        throw new TypeError(
            'In-app recipient ownership mismatch.',
        );
    }
}

export function normalizeMessageSchedule({
    scheduledAt,
    expiresAt,
    now = new Date(),
}) {
    const current = normalizeCommunicationDate(now);
    const scheduled = normalizeCommunicationDate(scheduledAt);
    const expiration = normalizeCommunicationDate(expiresAt);

    if (
        expiration.getTime() <= current.getTime() ||
        expiration.getTime() <= scheduled.getTime() ||
        expiration.getTime() - current.getTime() >
            PROTECTED_MESSAGE_POLICY.maximumLifetimeMs
    ) {
        throw new TypeError(
            'Invalid communication scheduling window.',
        );
    }

    return Object.freeze({
        scheduledAt: scheduled.toISOString(),
        expiresAt: expiration.toISOString(),
    });
}

export function toMessageSqlDate(value) {
    return normalizeCommunicationDate(new Date(value))
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
}

export function createProtectedRecipientReference(publicId) {
    return (
        PROTECTED_MESSAGE_POLICY.recipientReferencePrefix +
        assertCommunicationPublicId(publicId)
    );
}

export function normalizeMessageContent(value) {
    assertPlainRecord(value, [
        'channel',
        'recipient',
        'subject',
        'text',
    ]);

    const channel = assertCommunicationChannel(value.channel);

    const recipient = normalizeCommunicationRecipient(
        channel,
        value.recipient,
    );

    const text = assertCommunicationBody(
        channel,
        value.text,
    );

    const subject =
        value.subject === null
            ? null
            : assertCommunicationSubject(value.subject);

    if (
        channel === COMMUNICATION_CHANNEL.EMAIL &&
        subject === null
    ) {
        throw new TypeError('Email subject is required.');
    }

    if (
        channel === COMMUNICATION_CHANNEL.SMS &&
        subject !== null
    ) {
        throw new TypeError('SMS cannot contain a subject.');
    }

    return Object.freeze({
        channel,
        recipient,
        subject,
        text,
    });
}

export function normalizeMessageCreation(value) {
    assertPlainRecord(value, [
        'publicId',
        'clientId',
        'administratorId',
        'channel',
        'messageType',
        'recipient',
        'templateCode',
        'requestedLocale',
        'variables',
        'priority',
        'maxAttempts',
        'scheduledAt',
        'expiresAt',
    ]);

    const publicId = assertCommunicationPublicId(value.publicId);

    const channel = assertCommunicationChannel(value.channel);

    const messageType = assertGeneralMessageType(
        value.messageType,
    );

    const recipient = normalizeCommunicationRecipient(
        channel,
        value.recipient,
    );

    const owner = normalizeMessageOwner({
        clientId: value.clientId ?? null,
        administratorId: value.administratorId ?? null,
    });

    assertRecipientOwnership(channel, recipient, owner);

    const schedule = normalizeMessageSchedule({
        scheduledAt: value.scheduledAt,
        expiresAt: value.expiresAt,
    });

    return Object.freeze({
        publicId,
        ...owner,
        channel,
        messageType,
        recipient,
        templateCode: assertTemplateCode(value.templateCode),
        requestedLocale: normalizeCommunicationLocale(
            value.requestedLocale ??
                COMMUNICATION_DEFAULTS.defaultLocale,
        ),
        variables: normalizeTemplateVariables(
            value.variables ?? {},
        ),
        priority: assertCommunicationInteger(
            value.priority ?? COMMUNICATION_DEFAULTS.priority,
            0,
            COMMUNICATION_LIMITS.priority,
        ),
        maxAttempts: assertCommunicationInteger(
            value.maxAttempts ?? COMMUNICATION_DEFAULTS.maxAttempts,
            1,
            COMMUNICATION_LIMITS.maxAttempts,
        ),
        ...schedule,
    });
}
