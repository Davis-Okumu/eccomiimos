import {
    queryRows,
    queryOne,
} from '../../database/query.js';

import {
    assertCommunicationPublicId,
} from '../communications.policy.js';

const TEMPLATE_FIELDS = `
    public_id AS publicId,
    code,
    channel,
    locale,
    is_active AS active,
    created_at AS createdAt,
    updated_at AS updatedAt
`;

const MESSAGE_FIELDS = `
    public_id AS publicId,
    channel,
    status,
    attempt_count AS attemptCount,
    max_attempts AS maxAttempts,
    scheduled_at AS scheduledAt,
    next_attempt_at AS nextAttemptAt,
    sent_at AS sentAt,
    expires_at AS expiresAt,
    created_at AS createdAt,
    updated_at AS updatedAt
`;

const CHANNELS = new Set([
    'email',
    'sms',
]);

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Reporting transaction required.',
        );
    }
}

function normalizeLimit(value = 25) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 100
    ) {
        throw new TypeError(
            'Invalid reporting page size.',
        );
    }

    return value;
}

function normalizeChannel(value = null) {
    if (value === null) {
        return null;
    }

    if (!CHANNELS.has(value)) {
        throw new TypeError(
            'Invalid reporting channel.',
        );
    }

    return value;
}

function normalizeStatus(value = null) {
    if (value === null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !/^[a-z][a-z0-9_]{0,49}$/u.test(value)
    ) {
        throw new TypeError(
            'Invalid message status.',
        );
    }

    return value;
}

function normalizeCursor(value = null) {
    return value === null
        ? null
        : assertCommunicationPublicId(value);
}

function mapTemplate(row) {
    return Object.freeze({
        publicId: row.publicId,
        code: row.code,
        channel: row.channel,
        locale: row.locale,
        active: row.active === 1 || row.active === true,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    });
}

function mapMessage(row) {
    return Object.freeze({
        publicId: row.publicId,
        channel: row.channel,
        status: row.status,
        attemptCount: row.attemptCount,
        maxAttempts: row.maxAttempts,
        scheduledAt: row.scheduledAt,
        nextAttemptAt: row.nextAttemptAt,
        sentAt: row.sentAt,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    });
}

function paginate(rows, limit, mapper) {
    const hasMore = rows.length > limit;

    const items = rows
        .slice(0, limit)
        .map(mapper);

    return Object.freeze({
        items,
        pagination: Object.freeze({
            limit,
            hasMore,
            nextCursor: hasMore
                ? items.at(-1).publicId
                : null,
        }),
    });
}

export async function listReportingTemplates(
    {
        limit = 25,
        beforePublicId = null,
        channel = null,
        active = null,
    } = {},
    connection,
) {
    requireTransaction(connection);

    const size = normalizeLimit(limit);
    const cursor = normalizeCursor(beforePublicId);
    const selectedChannel = normalizeChannel(channel);

    if (
        active !== null &&
        typeof active !== 'boolean'
    ) {
        throw new TypeError(
            'Invalid template activity filter.',
        );
    }

    const filters = [
        "channel IN ('email', 'sms')",
    ];

    const parameters = [];

    if (selectedChannel !== null) {
        filters.push('channel = ?');
        parameters.push(selectedChannel);
    }

    if (active !== null) {
        filters.push('is_active = ?');
        parameters.push(active ? 1 : 0);
    }

    if (cursor !== null) {
        const anchor = await queryOne(
            `
            SELECT CAST(id AS CHAR) AS cursorId
            FROM communication_templates
            WHERE public_id = ?
              AND ${filters.join(' AND ')}
            `,
            [cursor, ...parameters],
            connection,
        );

        if (!anchor) {
            throw new TypeError(
                'Invalid template pagination cursor.',
            );
        }

        filters.push('id < ?');
        parameters.push(anchor.cursorId);
    }

    const rows = await queryRows(
        `
        SELECT ${TEMPLATE_FIELDS}
        FROM communication_templates
        WHERE ${filters.join(' AND ')}
        ORDER BY id DESC
        LIMIT ?
        `,
        [...parameters, size + 1],
        connection,
    );

    return paginate(rows, size, mapTemplate);
}

export async function inspectReportingTemplate(
    publicId,
    connection,
) {
    requireTransaction(connection);

    const row = await queryOne(
        `
        SELECT ${TEMPLATE_FIELDS}
        FROM communication_templates
        WHERE public_id = ?
          AND channel IN ('email', 'sms')
        `,
        [assertCommunicationPublicId(publicId)],
        connection,
    );

    return row ? mapTemplate(row) : null;
}

export async function listReportingMessages(
    {
        limit = 25,
        beforePublicId = null,
        channel = null,
        status = null,
    } = {},
    connection,
) {
    requireTransaction(connection);

    const size = normalizeLimit(limit);
    const cursor = normalizeCursor(beforePublicId);
    const selectedChannel = normalizeChannel(channel);
    const selectedStatus = normalizeStatus(status);

    const filters = [
        "channel IN ('email', 'sms')",
    ];

    const parameters = [];

    if (selectedChannel !== null) {
        filters.push('channel = ?');
        parameters.push(selectedChannel);
    }

    if (selectedStatus !== null) {
        filters.push('status = ?');
        parameters.push(selectedStatus);
    }

    if (cursor !== null) {
        const anchor = await queryOne(
            `
            SELECT CAST(id AS CHAR) AS cursorId
            FROM communication_messages
            WHERE public_id = ?
              AND ${filters.join(' AND ')}
            `,
            [cursor, ...parameters],
            connection,
        );

        if (!anchor) {
            throw new TypeError(
                'Invalid message pagination cursor.',
            );
        }

        filters.push('id < ?');
        parameters.push(anchor.cursorId);
    }

    const rows = await queryRows(
        `
        SELECT ${MESSAGE_FIELDS}
        FROM communication_messages
        WHERE ${filters.join(' AND ')}
        ORDER BY id DESC
        LIMIT ?
        `,
        [...parameters, size + 1],
        connection,
    );

    return paginate(rows, size, mapMessage);
}

export async function inspectReportingMessage(
    publicId,
    connection,
) {
    requireTransaction(connection);

    const row = await queryOne(
        `
        SELECT ${MESSAGE_FIELDS}
        FROM communication_messages
        WHERE public_id = ?
          AND channel IN ('email', 'sms')
        `,
        [assertCommunicationPublicId(publicId)],
        connection,
    );

    return row ? mapMessage(row) : null;
}

export async function getReportingStatistics(
    { channel = null } = {},
    connection,
) {
    requireTransaction(connection);

    const selectedChannel = normalizeChannel(channel);

    const filters = [
        "channel IN ('email', 'sms')",
    ];

    const parameters = [];

    if (selectedChannel !== null) {
        filters.push('channel = ?');
        parameters.push(selectedChannel);
    }

    const rows = await queryRows(
        `
        SELECT
            channel,
            status,
            CAST(COUNT(*) AS CHAR) AS messageCount
        FROM communication_messages
        WHERE ${filters.join(' AND ')}
        GROUP BY channel, status
        ORDER BY channel, status
        `,
        parameters,
        connection,
    );

    return Object.freeze({
        scope: 'communication_messages',

        groups: rows.map((row) => Object.freeze({
            channel: row.channel,
            status: row.status,
            messageCount: row.messageCount,
        })),

        deliveryAuthorized: false,
    });
}
