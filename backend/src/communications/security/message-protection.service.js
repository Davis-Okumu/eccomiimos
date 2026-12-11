import { config } from '../../config/env.js';

import {
    encryptText,
    decryptText,
} from '../../utils/crypto.utils.js';

import {
    assertPlainRecord,
    assertCommunicationPublicId,
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    PROTECTED_MESSAGE_POLICY,
    assertGeneralMessageType,
    normalizeMessageContent,
    normalizeMessageOwner,
    assertRecipientOwnership,
} from '../messages/message.policy.js';

const CONTEXT_PREFIX =
    'eccomiimos:general-communication:protected-message:v1';

function createProtectionContext({
    publicId,
    channel,
    messageType,
}) {
    return JSON.stringify([
        CONTEXT_PREFIX,
        assertCommunicationPublicId(publicId),
        channel,
        assertGeneralMessageType(messageType),
    ]);
}

function normalizeEnvelope(value) {
    assertPlainRecord(value, [
        'version',
        'publicId',
        'templateId',
        'clientId',
        'administratorId',
        'messageType',
        'channel',
        'recipient',
        'subject',
        'text',
    ]);

    if (
        value.version !==
        PROTECTED_MESSAGE_POLICY.envelopeVersion
    ) {
        throw new TypeError(
            'Unsupported protected message version.',
        );
    }

    const owner = normalizeMessageOwner({
        clientId: value.clientId,
        administratorId: value.administratorId,
    });

    const content = normalizeMessageContent({
        channel: value.channel,
        recipient: value.recipient,
        subject: value.subject,
        text: value.text,
    });

    assertRecipientOwnership(
        content.channel,
        content.recipient,
        owner,
    );

    return Object.freeze({
        version: PROTECTED_MESSAGE_POLICY.envelopeVersion,
        publicId: assertCommunicationPublicId(value.publicId),
        templateId: normalizeCommunicationDatabaseId(
            value.templateId,
        ),
        ...owner,
        messageType: assertGeneralMessageType(value.messageType),
        ...content,
    });
}

export function protectCommunicationMessage(value) {
    const envelope = normalizeEnvelope(value);

    const serialized = JSON.stringify(envelope);

    if (
        Buffer.byteLength(serialized, 'utf8') >
        PROTECTED_MESSAGE_POLICY.maximumEnvelopeBytes
    ) {
        throw new TypeError(
            'Protected message exceeds allowed size.',
        );
    }

    return encryptText(
        serialized,
        config.security.encryptionKey,
        createProtectionContext(envelope),
    );
}

export function openProtectedCommunicationMessage({
    encryptedPayload,
    publicId,
    templateId,
    clientId,
    administratorId,
    channel,
    messageType,
}) {
    if (
        typeof encryptedPayload !== 'string' ||
        encryptedPayload.length >
            PROTECTED_MESSAGE_POLICY.maximumEnvelopeBytes * 2 ||
        !/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
            .test(encryptedPayload)
    ) {
        throw new TypeError(
            'Invalid protected message envelope.',
        );
    }

    let envelope;

    try {
        const serialized = decryptText(
            encryptedPayload,
            config.security.encryptionKey,
            createProtectionContext({
                publicId,
                channel,
                messageType,
            }),
        );

        if (
            Buffer.byteLength(serialized, 'utf8') >
            PROTECTED_MESSAGE_POLICY.maximumEnvelopeBytes
        ) {
            throw new Error('Envelope size exceeded.');
        }

        envelope = normalizeEnvelope(JSON.parse(serialized));

        const owner = normalizeMessageOwner({
            clientId,
            administratorId,
        });

        if (
            envelope.publicId !== publicId ||
            envelope.templateId !==
                normalizeCommunicationDatabaseId(templateId) ||
            envelope.channel !== channel ||
            envelope.messageType !== messageType ||
            envelope.clientId !== owner.clientId ||
            envelope.administratorId !== owner.administratorId
        ) {
            throw new Error('Envelope association mismatch.');
        }
    } catch {
        throw new Error(
            'Protected communication message could not be opened.',
        );
    }

    return envelope;
}
