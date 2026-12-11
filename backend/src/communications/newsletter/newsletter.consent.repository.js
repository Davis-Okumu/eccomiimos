import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    normalizeNewsletterSubscriberId,
    requireNewsletterTransaction,
    assertNewsletterMutation,
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

export async function appendNewsletterConsentEvent(
    input,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const subscriberId = normalizeNewsletterSubscriberId(
        input.subscriberId,
    );

    const sourceByDecision = Object.freeze({
        opted_in: 'subscription_confirmation',
        opted_out: 'unsubscribe',
    });

    if (!Object.hasOwn(sourceByDecision, input.decision)) {
        throw new TypeError('Invalid newsletter consent decision.');
    }

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO communication_consent_history (
            public_id,
            subscriber_id,
            channel,
            purpose,
            decision,
            source,
            occurred_at
        )
        VALUES (
            ?, ?, 'email', 'newsletter',
            ?, ?, UTC_TIMESTAMP(6)
        )
        `,
        [
            publicId,
            subscriberId,
            input.decision,
            sourceByDecision[input.decision],
        ],
        connection,
    );

    assertNewsletterMutation(result);

    return Object.freeze({
        publicId,
        decision: input.decision,
    });
}

export async function findLatestNewsletterConsent(
    subscriberId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const rows = await queryRows(
        `
        SELECT
            decision,
            source,
            occurred_at
        FROM communication_consent_history
        WHERE subscriber_id = ?
          AND channel = 'email'
          AND purpose = 'newsletter'
        ORDER BY occurred_at DESC, id DESC
        LIMIT 1
        `,
        [normalizeNewsletterSubscriberId(subscriberId)],
        connection,
    );

    const row = rows[0] ?? null;

    return Object.freeze({
        affirmative:
            row?.decision === 'opted_in' &&
            row?.source === 'subscription_confirmation',
        decision: row?.decision ?? 'unknown',
    });
}
