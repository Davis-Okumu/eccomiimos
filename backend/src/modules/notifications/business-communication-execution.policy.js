import { createHmac } from 'node:crypto';

import {
    createBusinessDraftPublicId,
} from './business-communication-draft.policy.js';

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function normalizeExecutionLimit(value = 25) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 100
    ) {
        throw new TypeError(
            'Invalid communication execution limit.',
        );
    }

    return value;
}

export function assertEventMessageAssociation({
    eventPublicId,
    messagePublicId,
    channel,
}) {
    if (
        createBusinessDraftPublicId(
            eventPublicId,
            channel,
        ) !== messagePublicId
    ) {
        throw new Error(
            'Business message association mismatch.',
        );
    }

    return true;
}

export function assertProtectedBusinessMessage({
    authorization,
    metadata,
    envelope,
    rendered,
}) {
    const input = authorization?.input;
    const template = authorization?.template;

    if (
        authorization?.status !== 'authorized' ||
        !input ||
        !metadata ||
        !envelope ||
        !rendered ||
        metadata.publicId !== input.publicId ||
        metadata.channel !== input.channel ||
        metadata.messageType !== 'transactional' ||
        metadata.administratorId !== null ||
        String(metadata.clientId) !== String(input.clientId) ||
        String(metadata.templateId) !== String(template?.internalId) ||
        envelope.recipient !== input.recipient ||
        envelope.subject !== rendered.subject ||
        envelope.text !== rendered.text ||
        Date.parse(metadata.scheduledAt) !==
            Date.parse(input.scheduledAt) ||
        Date.parse(metadata.expiresAt) !==
            Date.parse(input.expiresAt) ||
        !Number.isFinite(Date.parse(metadata.expiresAt)) ||
        Date.parse(metadata.expiresAt) <= Date.now()
    ) {
        throw new Error(
            'Protected business message authorization failed.',
        );
    }

    return true;
}

export function createBusinessDispatchFingerprint({
    secret,
    binding,
    message,
}) {
    if (
        typeof secret !== 'string' ||
        !/^[a-f0-9]{128}$/i.test(secret) ||
        !UUID.test(message?.publicId) ||
        !['email', 'sms'].includes(message?.channel) ||
        message.channel !== binding?.channel ||
        message.messageType !== 'transactional'
    ) {
        throw new TypeError(
            'Invalid protected dispatch context.',
        );
    }

    const key = Buffer.from(secret, 'hex');

    try {
        return createHmac('sha256', key)
            .update(JSON.stringify([
                'eccomiimos:business-delivery-request:v1',
                binding.channel,
                binding.name,
                binding.accountKey,
                message.publicId,
                message.recipient,
                message.subject,
                message.text,
            ]))
            .digest('hex');
    } finally {
        key.fill(0);
    }
}

/**
 * Exactly one transport invocation follows a committed
 * dispatch preparation.
 *
 * A failed or ambiguous provider operation never causes
 * another send at this boundary.
 */
export async function executeCommittedBusinessDispatch({
    prepare,
    send,
    persist,
    uncertain,
}) {
    const context = await prepare();

    if (!context) {
        return Object.freeze({
            status: 'blocked',
            providerInvoked: false,
        });
    }

    try {
        const evidence = await send(context);

        if (
            evidence?.dispatchPublicId !==
                context.identity.dispatchPublicId ||
            evidence?.providerName !==
                context.identity.providerName ||
            evidence?.providerAccountKey !==
                context.identity.providerAccountKey ||
            evidence?.channel !== context.identity.channel ||
            !['accepted', 'delivered'].includes(
                evidence?.outcome?.status,
            ) ||
            evidence.outcome.retrySafe !== false
        ) {
            throw new Error(
                'Confirmed provider evidence unavailable.',
            );
        }

        const result = await persist(
            context,
            evidence,
        );

        if (
            !result ||
            result.status !== evidence.outcome.status
        ) {
            throw new Error(
                'Confirmed outcome persistence failed.',
            );
        }

        return Object.freeze({
            status: result.status,
            providerInvoked: true,
            retryAllowed: false,
        });

    } catch {
        try {
            await uncertain(context);

            return Object.freeze({
                status: 'uncertain',
                providerInvoked: true,
                retryAllowed: false,
            });

        } catch {
            return Object.freeze({
                status: 'uncertain_recovery_required',
                providerInvoked: true,
                retryAllowed: false,
            });
        }
    }
}