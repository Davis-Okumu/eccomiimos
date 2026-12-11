import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    normalizeNewsletterEmail,
    normalizeNewsletterSubscriberId,
    assertNewsletterTokenPurpose,
    requireNewsletterTransaction,
    assertNewsletterMutation,
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

import {
    NEWSLETTER_LIMITS,
    NEWSLETTER_TOKEN_PURPOSE,
} from './newsletter.constants.js';

function assertTokenHash(value) {
    if (
        typeof value !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value)
    ) {
        throw new TypeError('Invalid newsletter token hash.');
    }

    return value;
}

export async function lockNewsletterSubscriberByEmail(
    email,
    connection,
) {
    requireNewsletterTransaction(connection);

    const normalized = normalizeNewsletterEmail(email);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            email,
            status,
            confirmed_at,
            unsubscribed_at
        FROM newsletter_subscribers
        WHERE email = ?
        LIMIT 1
        FOR UPDATE
        `,
        [normalized],
        connection,
    );

    const row = rows[0] ?? null;

    if (row && row.email !== normalized) {
        throw new Error('Newsletter email identity conflict.');
    }

    return row;
}

export async function lockNewsletterSubscriberById(
    subscriberId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const id = normalizeNewsletterSubscriberId(subscriberId);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            email,
            status,
            confirmed_at,
            unsubscribed_at
        FROM newsletter_subscribers
        WHERE id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [id],
        connection,
    );

    return rows[0] ?? null;
}

export async function persistPendingNewsletterSubscriber(
    input,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const email = normalizeNewsletterEmail(input.email);

    if (input.consent !== true) {
        throw new TypeError('Explicit consent required.');
    }

    const publicId = randomUUID();

    await executeMutation(
        `
        INSERT INTO newsletter_subscribers (
            public_id,
            email,
            name,
            status,
            consent_source
        )
        VALUES (?, ?, ?, 'pending', 'public_form')
        ON DUPLICATE KEY UPDATE
            public_id = public_id
        `,
        [
            publicId,
            email,
            input.name ?? null,
        ],
        connection,
    );

    const subscriber = await lockNewsletterSubscriberByEmail(
        email,
        connection,
    );

    if (!subscriber) {
        throw new Error('Subscriber persistence unavailable.');
    }

    return subscriber;
}

export async function persistNewsletterToken(
    input,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const subscriberId = normalizeNewsletterSubscriberId(
        input.subscriberId,
    );

    const purpose = assertNewsletterTokenPurpose(
        input.purpose,
    );

    const tokenHash = assertTokenHash(input.tokenHash);

    const subscriber = await lockNewsletterSubscriberById(
        subscriberId,
        connection,
    );

    if (!subscriber) {
        throw new Error('Newsletter subscriber unavailable.');
    }

    if (
        purpose === NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION &&
        subscriber.status !== 'pending'
    ) {
        throw new Error('Subscriber is not pending.');
    }

    if (
        purpose === NEWSLETTER_TOKEN_PURPOSE.UNSUBSCRIBE &&
        subscriber.status !== 'confirmed'
    ) {
        throw new Error('Subscriber is not confirmed.');
    }

    const lifetimeSeconds =
        purpose === NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION
            ? NEWSLETTER_LIMITS.confirmationLifetimeSeconds
            : NEWSLETTER_LIMITS.unsubscribeLifetimeSeconds;

    if (purpose === NEWSLETTER_TOKEN_PURPOSE.CONFIRMATION) {
        const recent = await queryRows(
            `
            SELECT public_id
            FROM newsletter_tokens
            WHERE subscriber_id = ?
              AND purpose = 'confirmation'
              AND created_at > TIMESTAMPADD(
                  SECOND, ?, UTC_TIMESTAMP(6)
              )
            LIMIT 1
            FOR UPDATE
            `,
            [
                subscriberId,
                -NEWSLETTER_LIMITS.minimumResendIntervalSeconds,
            ],
            connection,
        );

        if (recent.length > 0) {
            return Object.freeze({
                created: false,
                reason: 'cooldown',
            });
        }

        await executeMutation(
            `
            UPDATE newsletter_tokens
            SET invalidated_at = UTC_TIMESTAMP(6)
            WHERE subscriber_id = ?
              AND purpose = 'confirmation'
              AND consumed_at IS NULL
              AND invalidated_at IS NULL
            `,
            [subscriberId],
            connection,
        );
    }

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO newsletter_tokens (
            public_id,
            subscriber_id,
            purpose,
            token_hash,
            expires_at
        )
        VALUES (
            ?, ?, ?, ?,
            TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(6))
        )
        `,
        [
            publicId,
            subscriberId,
            purpose,
            tokenHash,
            lifetimeSeconds,
        ],
        connection,
    );

    assertNewsletterMutation(result);

    return Object.freeze({
        publicId,
        created: true,
    });
}

export async function lockNewsletterToken(
    input,
    connection,
) {
    requireNewsletterTransaction(connection);

    const purpose = assertNewsletterTokenPurpose(
        input.purpose,
    );

    const tokenHash = assertTokenHash(input.tokenHash);

    const references = await queryRows(
        `
        SELECT CAST(subscriber_id AS CHAR) AS subscriber_id
        FROM newsletter_tokens
        WHERE token_hash = ?
          AND purpose = ?
        LIMIT 1
        `,
        [tokenHash, purpose],
        connection,
    );

    if (references.length === 0) {
        return null;
    }

    const subscriber = await lockNewsletterSubscriberById(
        references[0].subscriber_id,
        connection,
    );

    if (!subscriber) {
        return null;
    }

    const tokens = await queryRows(
        `
        SELECT
            public_id,
            CAST(subscriber_id AS CHAR) AS subscriber_id
        FROM newsletter_tokens
        WHERE token_hash = ?
          AND purpose = ?
          AND subscriber_id = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
          AND expires_at > UTC_TIMESTAMP(6)
        LIMIT 1
        FOR UPDATE
        `,
        [
            tokenHash,
            purpose,
            subscriber.internal_id,
        ],
        connection,
    );

    if (tokens.length === 0) {
        return null;
    }

    return Object.freeze({
        subscriber,
        tokenPublicId: tokens[0].public_id,
    });
}

export async function consumeNewsletterToken(
    input,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const result = await executeMutation(
        `
        UPDATE newsletter_tokens
        SET consumed_at = UTC_TIMESTAMP(6)
        WHERE public_id = ?
          AND subscriber_id = ?
          AND purpose = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
          AND expires_at > UTC_TIMESTAMP(6)
        `,
        [
            input.tokenPublicId,
            normalizeNewsletterSubscriberId(input.subscriberId),
            assertNewsletterTokenPurpose(input.purpose),
        ],
        connection,
    );

    assertNewsletterMutation(result);
}

export async function confirmNewsletterSubscriber(
    subscriberId,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const result = await executeMutation(
        `
        UPDATE newsletter_subscribers
        SET
            status = 'confirmed',
            consent_source = 'subscription_confirmation',
            consented_at = UTC_TIMESTAMP(6),
            confirmed_at = UTC_TIMESTAMP(6),
            unsubscribed_at = NULL
        WHERE id = ?
          AND status = 'pending'
          AND unsubscribed_at IS NULL
        `,
        [normalizeNewsletterSubscriberId(subscriberId)],
        connection,
    );

    assertNewsletterMutation(result);
}

export async function unsubscribeNewsletterSubscriber(
    subscriberId,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const id = normalizeNewsletterSubscriberId(subscriberId);

    const result = await executeMutation(
        `
        UPDATE newsletter_subscribers
        SET
            status = 'unsubscribed',
            unsubscribed_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND status = 'confirmed'
        `,
        [id],
        connection,
    );

    assertNewsletterMutation(result);

    await executeMutation(
        `
        UPDATE newsletter_tokens
        SET invalidated_at = UTC_TIMESTAMP(6)
        WHERE subscriber_id = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
        `,
        [id],
        connection,
    );
}
