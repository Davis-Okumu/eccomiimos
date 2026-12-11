import {
    assertProtectedDraftRecipient,
} from './message.eligibility.js';

import {
    resolveCommunicationTemplate,
} from '../templates/template.service.js';

import {
    renderCommunicationTemplate,
} from '../rendering/template.renderer.js';

import {
    PROTECTED_MESSAGE_POLICY,
    normalizeMessageCreation,
    requireMessageTransaction,
} from './message.policy.js';

import {
    protectCommunicationMessage,
    openProtectedCommunicationMessage,
} from '../security/message-protection.service.js';

import {
    findProtectedMessageMetadata,
    lockProtectedMessage,
    insertProtectedMessage,
    cancelProtectedDraft,
} from './message.repository.js';

import {
    NotFoundError,
    ConflictError,
} from '../../errors/index.js';

/**
 * Internal service.
 *
 * The caller must establish trusted recipient ownership,
 * authorization and transaction boundaries.
 *
 * This service must not be mounted directly as an HTTP API.
 */

function projectMessage(metadata) {
    if (!metadata) {
        throw new Error('Protected message metadata unavailable.');
    }

    return Object.freeze({
        publicId: metadata.publicId,
        channel: metadata.channel,
        messageType: metadata.messageType,
        status: metadata.status,
        priority: metadata.priority,
        attemptCount: metadata.attemptCount,
        maxAttempts: metadata.maxAttempts,
        scheduledAt: metadata.scheduledAt,
        expiresAt: metadata.expiresAt,
        createdAt: metadata.createdAt,
    });
}

function toRenderableTemplate(template) {
    return {
        code: template.code,
        channel: template.channel,
        locale: template.locale,
        subjectTemplate: template.subjectTemplate,
        bodyTemplate: template.bodyTemplate,
        isActive: template.active,
    };
}

function equivalentDate(left, right) {
    const first = Date.parse(left);
    const second = Date.parse(right);

    return (
        Number.isFinite(first) &&
        Number.isFinite(second) &&
        first === second
    );
}

function assertEquivalentMessage(
    existing,
    candidate,
    envelope,
) {
    const metadata = existing.metadata;

    if (
        metadata.status !== 'draft' ||
        metadata.templateId !== candidate.templateId ||
        metadata.clientId !== candidate.clientId ||
        metadata.administratorId !== candidate.administratorId ||
        metadata.channel !== candidate.channel ||
        metadata.messageType !== candidate.messageType ||
        metadata.priority !== candidate.priority ||
        metadata.maxAttempts !== candidate.maxAttempts ||
        !equivalentDate(
            metadata.scheduledAt,
            candidate.scheduledAt,
        ) ||
        !equivalentDate(
            metadata.expiresAt,
            candidate.expiresAt,
        )
    ) {
        throw new ConflictError();
    }

    const stored = openProtectedCommunicationMessage({
        encryptedPayload: existing.encryptedPayload,
        ...metadata,
    });

    if (
        stored.recipient !== envelope.recipient ||
        stored.subject !== envelope.subject ||
        stored.text !== envelope.text
    ) {
        throw new ConflictError();
    }
}

export async function createProtectedCommunicationDraft(
    input,
    connection,
) {
    requireMessageTransaction(connection);

    const normalized = normalizeMessageCreation(input);

    await assertProtectedDraftRecipient(normalized, connection);

    const template = await resolveCommunicationTemplate(
        {
            code: normalized.templateCode,
            channel: normalized.channel,
            requestedLocale: normalized.requestedLocale,
        },
        connection,
    );

    const rendered = renderCommunicationTemplate({
        template: toRenderableTemplate(template),
        variables: normalized.variables,
    });

    const candidate = {
        publicId: normalized.publicId,
        templateId: template.internalId,
        clientId: normalized.clientId,
        administratorId: normalized.administratorId,
        channel: normalized.channel,
        messageType: normalized.messageType,
        priority: normalized.priority,
        maxAttempts: normalized.maxAttempts,
        scheduledAt: normalized.scheduledAt,
        expiresAt: normalized.expiresAt,
    };

    const envelope = {
        version: PROTECTED_MESSAGE_POLICY.envelopeVersion,
        publicId: candidate.publicId,
        templateId: candidate.templateId,
        clientId: candidate.clientId,
        administratorId: candidate.administratorId,
        messageType: candidate.messageType,
        channel: candidate.channel,
        recipient: normalized.recipient,
        subject: rendered.subject,
        text: rendered.text,
    };

    const existing = await lockProtectedMessage(
        candidate.publicId,
        connection,
    );

    if (existing) {
        assertEquivalentMessage(
            existing,
            candidate,
            envelope,
        );

        return Object.freeze({
            created: false,
            message: projectMessage(existing.metadata),
        });
    }

    const encryptedPayload =
        protectCommunicationMessage(envelope);

    const metadata = await insertProtectedMessage(
        {
            ...candidate,
            encryptedPayload,
        },
        connection,
    );

    return Object.freeze({
        created: true,
        message: projectMessage(metadata),
    });
}

export async function getProtectedCommunicationMetadata(
    publicId,
    executor,
) {
    const metadata = await findProtectedMessageMetadata(
        publicId,
        executor,
    );

    if (!metadata) {
        throw new NotFoundError();
    }

    return projectMessage(metadata);
}

export async function cancelProtectedCommunicationDraft(
    publicId,
    connection,
) {
    requireMessageTransaction(connection);

    const existing = await lockProtectedMessage(
        publicId,
        connection,
    );

    if (!existing) {
        throw new NotFoundError();
    }

    if (existing.metadata.status === 'cancelled') {
        return projectMessage(existing.metadata);
    }

    if (existing.metadata.status !== 'draft') {
        throw new ConflictError();
    }

    const cancelled = await cancelProtectedDraft(
        publicId,
        connection,
    );

    if (!cancelled) {
        throw new ConflictError();
    }

    return getProtectedCommunicationMetadata(
        publicId,
        connection,
    );
}

export function getProtectedMessageCapabilities() {
    return Object.freeze({
        protectedDraftPersistence: true,
        encryptedRecipient: true,
        encryptedSubject: true,
        encryptedBody: true,
        templateRendering: true,
        draftCancellation: true,
        authenticationDeliverySupported: false,
        deliveryEnabled: false,
        marketingEnabled: false,
        automaticRetryEnabled: false,
        publicApiEnabled: false,
    });
}
