import {
    createHash,
    timingSafeEqual,
} from 'node:crypto';

import {
    normalizeProviderMessage,
    normalizeProviderResult,
} from './provider.contract.js';

const evidenceRegistry = new WeakMap();

const PROVIDERS = Object.freeze({
    email: 'resend',
    sms: 'africastalking',
});

function assertIdentifier(value, maximum = 100) {
    if (
        typeof value !== 'string' ||
        value.length > maximum ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:@-]*$/.test(value)
    ) {
        throw new TypeError(
            'Invalid transport evidence identifier.',
        );
    }

    return value;
}

function normalizeIdentity(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            'Transport evidence identity required.',
        );
    }

    const channel = input.channel;

    if (
        !Object.hasOwn(PROVIDERS, channel) ||
        PROVIDERS[channel] !== input.providerName
    ) {
        throw new TypeError(
            'Transport provider identity mismatch.',
        );
    }

    return Object.freeze({
        channel,

        providerName:
            input.providerName,

        providerAccountKey:
            assertIdentifier(
                input.providerAccountKey,
            ),

        dispatchPublicId:
            assertIdentifier(
                input.dispatchPublicId,
                36,
            ),

        idempotencyKey:
            assertIdentifier(
                input.idempotencyKey,
                256,
            ),
    });
}

function messageDigest(message, channel) {
    const normalized =
        normalizeProviderMessage(
            message,
            channel,
        );

    return createHash('sha256')
        .update(
            JSON.stringify([
                normalized.publicId,
                normalized.channel,
                normalized.messageType,
                normalized.recipient,
                normalized.subject,
                normalized.text,
            ]),
            'utf8',
        )
        .digest();
}

function identitiesMatch(left, right) {
    return (
        left.channel === right.channel &&
        left.providerName === right.providerName &&
        left.providerAccountKey ===
            right.providerAccountKey &&
        left.dispatchPublicId ===
            right.dispatchPublicId &&
        left.idempotencyKey ===
            right.idempotencyKey
    );
}

/**
 * Construct an internal evidence recorder.
 *
 * This is process-local provenance, not cryptographic
 * authentication of a remote provider.
 *
 * Only trusted application composition may retain
 * the returned recorder.
 */
export function createTransportEvidenceRecorder({
    channel,
    providerName,
}) {
    if (
        !Object.hasOwn(PROVIDERS, channel) ||
        PROVIDERS[channel] !== providerName
    ) {
        throw new TypeError(
            'Unsupported transport evidence provider.',
        );
    }

    function record({
        result,
        message,
        identity,
    }) {
        const context =
            normalizeIdentity(identity);

        if (
            context.channel !== channel ||
            context.providerName !== providerName
        ) {
            throw new Error(
                'Evidence recorder identity mismatch.',
            );
        }

        const outcome =
            normalizeProviderResult(result);

        const digest =
            messageDigest(message, channel);

        const evidence = Object.freeze({
            status: outcome.status,
            providerMessageId:
                outcome.providerMessageId,

            failureCode:
                outcome.failureCode,

            retryable: false,
        });

        evidenceRegistry.set(
            evidence,
            Object.freeze({
                identity: context,
                digest,
                outcome,
            }),
        );

        return evidence;
    }

    return record;
}

/**
 * Validate process-local evidence against the
 * expected dispatch and original message.
 *
 * No raw message content or credentials are returned.
 */
export function inspectTransportEvidence(
    evidence,
    {
        identity,
        message,
    },
) {
    const stored =
        evidenceRegistry.get(evidence);

    if (!stored) {
        throw new TypeError(
            'Registered transport evidence required.',
        );
    }

    const expected =
        normalizeIdentity(identity);

    if (
        !identitiesMatch(
            stored.identity,
            expected,
        )
    ) {
        throw new Error(
            'Transport evidence dispatch mismatch.',
        );
    }

    const digest =
        messageDigest(
            message,
            expected.channel,
        );

    if (
        !timingSafeEqual(
            stored.digest,
            digest,
        )
    ) {
        throw new Error(
            'Transport evidence message mismatch.',
        );
    }

    return Object.freeze({
        status: stored.outcome.status,

        providerMessageId:
            stored.outcome.providerMessageId,

        failureCode:
            stored.outcome.failureCode,

        retryable: false,

        processLocalProvenance: true,

        persistenceAuthorized: false,
    });
}

export function getTransportEvidenceCapabilities() {
    return Object.freeze({
        processLocalEvidenceRegistry: true,
        dispatchIdentityBinding: true,
        providerAccountBinding: true,
        messageDigestBinding: true,
        rawPayloadRetention: false,
        remoteProviderAuthentication: false,
        persistenceAuthorization: false,
        automaticRetryAuthorization: false,
        runtimeVerified: false,
    });
}