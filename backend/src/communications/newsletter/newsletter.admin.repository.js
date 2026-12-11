import {
    queryRows,
} from '../../database/query.js';

import {
    normalizeNewsletterPagination,
    normalizeNewsletterPublicId,
    requireNewsletterTransaction,
    assertNewsletterActivationAllowed,
} from './newsletter.policy.js';

export async function listNewsletterSubscribers(
    input,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const options = normalizeNewsletterPagination(input);

    let cursorId = null;

    if (options.beforePublicId !== null) {
        const cursors = await queryRows(
            `
            SELECT CAST(id AS CHAR) AS internal_id
            FROM newsletter_subscribers
            WHERE public_id = ?
            LIMIT 1
            `,
            [options.beforePublicId],
            connection,
        );

        if (cursors.length !== 1) {
            throw new Error('Invalid newsletter cursor.');
        }

        cursorId = cursors[0].internal_id;
    }

    const rows = await queryRows(
        `
        SELECT
            public_id,
            status,
            DATE_FORMAT(
                confirmed_at,
                '%Y-%m-%dT%H:%i:%s.%fZ'
            ) AS confirmed_at,
            DATE_FORMAT(
                unsubscribed_at,
                '%Y-%m-%dT%H:%i:%s.%fZ'
            ) AS unsubscribed_at
        FROM newsletter_subscribers
        WHERE (? IS NULL OR status = ?)
          AND (? IS NULL OR id < ?)
        ORDER BY id DESC
        LIMIT ?
        `,
        [
            options.status,
            options.status,
            cursorId,
            cursorId,
            options.limit + 1,
        ],
        connection,
    );

    const hasMore = rows.length > options.limit;

    const items = rows.slice(0, options.limit).map(
        (row) => Object.freeze({
            publicId: row.public_id,
            status: row.status,
            confirmedAt: row.confirmed_at,
            unsubscribedAt: row.unsubscribed_at,
        }),
    );

    return Object.freeze({
        items: Object.freeze(items),
        hasMore,
        nextCursor:
            hasMore
                ? items.at(-1).publicId
                : null,
    });
}

export async function inspectNewsletterSubscriber(
    publicId,
    connection,
) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const rows = await queryRows(
        `
        SELECT
            public_id,
            status,
            confirmed_at IS NOT NULL AS confirmed,
            unsubscribed_at IS NOT NULL AS unsubscribed
        FROM newsletter_subscribers
        WHERE public_id = ?
        LIMIT 1
        `,
        [normalizeNewsletterPublicId(publicId)],
        connection,
    );

    const row = rows[0] ?? null;

    if (!row) {
        return null;
    }

    return Object.freeze({
        publicId: row.public_id,
        status: row.status,
        confirmed: Number(row.confirmed) === 1,
        unsubscribed: Number(row.unsubscribed) === 1,
    });
}

export async function getNewsletterStatistics(connection) {
    assertNewsletterActivationAllowed();
    requireNewsletterTransaction(connection);

    const rows = await queryRows(
        `
        SELECT
            status,
            CAST(COUNT(*) AS CHAR) AS subscriber_count
        FROM newsletter_subscribers
        GROUP BY status
        `,
        [],
        connection,
    );

    return Object.freeze(
        rows.map((row) => Object.freeze({
            status: row.status,
            count: row.subscriber_count,
        })),
    );
}
