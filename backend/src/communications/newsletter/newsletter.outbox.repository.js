import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireNewsletterTransaction,
    assertNewsletterMutation,
    assertNewsletterActivationAllowed,
    normalizeNewsletterEmail,
} from './newsletter.policy.js';

import {
    hashNewsletterToken,
} from './newsletter.token.service.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    createNewsletterProtectionService,
} from './newsletter.protection.service.js';

export function createNewsletterOutboxRepository({
    secret,
    encryptionKey,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    const protection =
        createNewsletterProtectionService({
            encryptionKey,
        });

    async function prepareTokenDelivery(
        input,
        connection,
    ) {
        assertNewsletterActivationAllowed();
        requireNewsletterTransaction(connection);

        if (
            !['confirmation', 'unsubscribe'].includes(
                input.purpose,
            )
        ) {
            throw new TypeError(
                'Invalid newsletter token delivery purpose.',
            );
        }

        const email = normalizeNewsletterEmail(
            input.email,
        );

        const tokenHash = hashNewsletterToken(
            input.rawToken,
            input.purpose,
        );

        const identity =
            await fingerprints.fingerprintVerifiedRecipient({
                channel: 'email',
                recipient: email,
            }, connection);

        const subscribers = await queryRows(
            `
            SELECT
                CAST(id AS CHAR) AS internal_id,
                public_id,
                email,
                status
            FROM newsletter_subscribers
            WHERE public_id = ?
            LIMIT 1
            FOR UPDATE
            `,
            [input.subscriberPublicId],
            connection,
        );

        const subscriber = subscribers[0];

        const expectedStatus =
            input.purpose === 'confirmation'
                ? 'pending'
                : 'confirmed';

        if (
            !subscriber ||
            subscriber.email !== email ||
            subscriber.status !== expectedStatus
        ) {
            throw new Error(
                'Subscriber token delivery state invalid.',
            );
        }

        const tokens = await queryRows(
            `
            SELECT public_id
            FROM newsletter_tokens
            WHERE subscriber_id = ?
              AND token_hash = ?
              AND purpose = ?
              AND consumed_at IS NULL
              AND invalidated_at IS NULL
              AND expires_at > UTC_TIMESTAMP(6)
            LIMIT 1
            FOR UPDATE
            `,
            [
                subscriber.internal_id,
                tokenHash,
                input.purpose,
            ],
            connection,
        );

        if (tokens.length !== 1) {
            throw new Error(
                'Valid persisted newsletter token required.',
            );
        }

        const publicId = randomUUID();

        const encryptedPayload = protection.seal({
            publicId,
            subscriberPublicId: subscriber.public_id,
            purpose: input.purpose,
        }, {
            version: 1,
            recipient: email,
            rawToken: input.rawToken,
            purpose: input.purpose,
        });

        const result = await executeMutation(
            `
            INSERT INTO newsletter_delivery_outbox (
                public_id,
                subscriber_id,
                token_hash,
                recipient_fingerprint,
                fingerprint_version,
                purpose,
                encrypted_payload,
                status,
                available_at,
                expires_at
            )
            SELECT
                ?, subscriber_id, ?, ?, ?, ?, ?,
                'pending', UTC_TIMESTAMP(6), expires_at
            FROM newsletter_tokens
            WHERE public_id = ?
              AND consumed_at IS NULL
              AND invalidated_at IS NULL
              AND expires_at > UTC_TIMESTAMP(6)
            `,
            [
                publicId,
                tokenHash,
                identity.fingerprint,
                identity.fingerprintVersion,
                input.purpose,
                encryptedPayload,
                tokens[0].public_id,
            ],
            connection,
        );

        assertNewsletterMutation(result);

        return Object.freeze({
            prepared: true,
            publicId,
            deliveryAuthorized: false,
        });
    }

    return Object.freeze({
        prepareTokenDelivery,
    });
}
