import {
    queryRows,
    queryOne,
} from '../../database/query.js';

import {
    assertCommunicationPublicId,
} from '../communications.policy.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

const OUTBOX_COLUMNS = `
    o.public_id AS publicId,
    o.purpose,
    o.status,
    o.attempt_count AS attemptCount,
    o.available_at AS availableAt,
    o.expires_at AS expiresAt,
    o.completed_at AS completedAt,
    o.created_at AS createdAt,
    o.updated_at AS updatedAt
`;

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError('Reporting transaction required.');
    }
}

function normalizeLimit(value = 25) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 100
    ) {
        throw new TypeError('Invalid reporting page size.');
    }

    return value;
}

function requireRecord(row) {
    if (!row) {
        throw new NotFoundError();
    }

    return row;
}

function page(rows, limit) {
    const hasMore = rows.length > limit;

    const items = rows.slice(0, limit).map(
        row => Object.freeze(row),
    );

    return Object.freeze({
        items: Object.freeze(items),
        hasMore,
        nextCursor: hasMore
            ? items.at(-1).publicId
            : null,
        deliveryAuthorized: false,
    });
}

export async function inspectTemplateContent(
    publicId,
    connection,
) {
    requireTransaction(connection);
    assertCommunicationPublicId(publicId);

    const row = await queryOne(
        `
        SELECT
            public_id AS publicId,
            code,
            channel,
            locale,
            subject_template AS subjectTemplate,
            body_template AS bodyTemplate,
            is_active AS isActive,
            created_at AS createdAt,
            updated_at AS updatedAt
        FROM communication_templates
        WHERE public_id = ?
        `,
        [publicId],
        connection,
    );

    requireRecord(row);

    return Object.freeze({
        publicId: row.publicId,
        code: row.code,
        channel: row.channel,
        locale: row.locale,
        subjectTemplate: row.subjectTemplate,
        bodyTemplate: row.bodyTemplate,
        isActive: Number(row.isActive) === 1,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        deliveryAuthorized: false,
    });
}

export async function listNewsletterOutbox(
    {
        limit = 25,
        beforePublicId = null,
    } = {},
    connection,
) {
    requireTransaction(connection);

    const pageSize = normalizeLimit(limit);
    const parameters = [];
    let condition = '';

    if (beforePublicId !== null) {
        assertCommunicationPublicId(beforePublicId);

        const cursor = await queryOne(
            `
            SELECT CAST(id AS CHAR) AS internalId
            FROM newsletter_delivery_outbox
            WHERE public_id = ?
            `,
            [beforePublicId],
            connection,
        );

        requireRecord(cursor);

        condition = 'WHERE o.id < ?';
        parameters.push(cursor.internalId);
    }

    parameters.push(pageSize + 1);

    const rows = await queryRows(
        `
        SELECT ${OUTBOX_COLUMNS}
        FROM newsletter_delivery_outbox o
        ${condition}
        ORDER BY o.id DESC
        LIMIT ?
        `,
        parameters,
        connection,
    );

    return page(rows, pageSize);
}

export async function inspectNewsletterOutbox(
    publicId,
    connection,
) {
    requireTransaction(connection);
    assertCommunicationPublicId(publicId);

    const row = await queryOne(
        `
        SELECT ${OUTBOX_COLUMNS}
        FROM newsletter_delivery_outbox o
        WHERE o.public_id = ?
        `,
        [publicId],
        connection,
    );

    return Object.freeze({
        ...requireRecord(row),
        deliveryAuthorized: false,
    });
}

export async function listDeliveryAttempts(
    {
        publicId,
        limit = 25,
        beforePublicId = null,
    },
    connection,
) {
    requireTransaction(connection);
    assertCommunicationPublicId(publicId);

    const pageSize = normalizeLimit(limit);

    const parent = await queryOne(
        `
        SELECT CAST(id AS CHAR) AS internalId
        FROM communication_messages
        WHERE public_id = ?
        `,
        [publicId],
        connection,
    );

    requireRecord(parent);

    const parameters = [parent.internalId];
    let cursorCondition = '';

    if (beforePublicId !== null) {
        assertCommunicationPublicId(beforePublicId);

        const cursor = await queryOne(
            `
            SELECT CAST(id AS CHAR) AS internalId
            FROM communication_delivery_attempts
            WHERE public_id = ?
              AND message_id = ?
            `,
            [beforePublicId, parent.internalId],
            connection,
        );

        requireRecord(cursor);

        cursorCondition = 'AND a.id < ?';
        parameters.push(cursor.internalId);
    }

    parameters.push(pageSize + 1);

    const rows = await queryRows(
        `
        SELECT
            a.public_id AS publicId,
            a.attempt_number AS attemptNumber,
            a.status,
            a.completed_at AS completedAt,
            a.created_at AS createdAt
        FROM communication_delivery_attempts a
        WHERE a.message_id = ?
        ${cursorCondition}
        ORDER BY a.id DESC
        LIMIT ?
        `,
        parameters,
        connection,
    );

    return page(rows, pageSize);
}

export async function listNewsletterDispatchAttempts(
    {
        publicId,
        limit = 25,
        beforePublicId = null,
    },
    connection,
) {
    requireTransaction(connection);
    assertCommunicationPublicId(publicId);

    const pageSize = normalizeLimit(limit);

    const parent = await queryOne(
        `
        SELECT CAST(id AS CHAR) AS internalId
        FROM newsletter_delivery_outbox
        WHERE public_id = ?
        `,
        [publicId],
        connection,
    );

    requireRecord(parent);

    const parameters = [parent.internalId];
    let cursorCondition = '';

    if (beforePublicId !== null) {
        assertCommunicationPublicId(beforePublicId);

        const cursor = await queryOne(
            `
            SELECT CAST(id AS CHAR) AS internalId
            FROM newsletter_dispatch_attempts
            WHERE public_id = ?
              AND outbox_id = ?
            `,
            [beforePublicId, parent.internalId],
            connection,
        );

        requireRecord(cursor);

        cursorCondition = 'AND a.id < ?';
        parameters.push(cursor.internalId);
    }

    parameters.push(pageSize + 1);

    const rows = await queryRows(
        `
        SELECT
            a.public_id AS publicId,
            a.attempt_number AS attemptNumber,
            a.status,
            a.started_at AS startedAt,
            a.resolved_at AS resolvedAt,
            a.created_at AS createdAt,
            a.updated_at AS updatedAt
        FROM newsletter_dispatch_attempts a
        WHERE a.outbox_id = ?
        ${cursorCondition}
        ORDER BY a.id DESC
        LIMIT ?
        `,
        parameters,
        connection,
    );

    return page(rows, pageSize);
}
