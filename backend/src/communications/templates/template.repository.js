import {
    queryRows,
    queryOne,
} from '../../database/query.js';

import {
    assertCommunicationChannel,
    assertTemplateCode,
} from '../communications.policy.js';

import {
    normalizeCommunicationLocale,
} from './locale.policy.js';

const TABLES = Object.freeze({
    communication: 'communication_templates',
    notification: 'notification_templates',
});

const SELECT_FIELDS = `
    CAST(id AS CHAR) AS internal_id,
    public_id,
    code,
    channel,
    locale,
    subject_template,
    body_template,
    is_active,
    DATE_FORMAT(
        created_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS created_at,
    DATE_FORMAT(
        updated_at,
        '%Y-%m-%dT%H:%i:%s.%fZ'
    ) AS updated_at
`;

function resolveTable(kind) {
    if (
        typeof kind !== 'string' ||
        !Object.hasOwn(TABLES, kind)
    ) {
        throw new TypeError('Unsupported template kind.');
    }

    return TABLES[kind];
}

function assertPublicId(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) ||
        value === '00000000-0000-0000-0000-000000000000'
    ) {
        throw new TypeError('Invalid template identifier.');
    }

    return value;
}

function mapTemplate(row) {
    if (!row) {
        return null;
    }

    if (
        typeof row.internal_id !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(row.internal_id) ||
        BigInt(row.internal_id) > 18446744073709551615n ||
        ![0, 1].includes(row.is_active) ||
        typeof row.body_template !== 'string' ||
        (
            row.subject_template !== null &&
            typeof row.subject_template !== 'string'
        )
    ) {
        throw new Error('Invalid stored template record.');
    }

    return Object.freeze({
        internalId: row.internal_id,
        publicId: assertPublicId(row.public_id),
        code: assertTemplateCode(row.code),
        channel: assertCommunicationChannel(row.channel),
        locale: normalizeCommunicationLocale(row.locale),
        subjectTemplate: row.subject_template,
        bodyTemplate: row.body_template,
        active: row.is_active === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    });
}

export async function findTemplateByPublicId(
    {
        kind,
        publicId,
        activeOnly = true,
    },
    executor,
) {
    const table = resolveTable(kind);

    if (typeof activeOnly !== 'boolean') {
        throw new TypeError('Invalid template activity filter.');
    }

    const row = await queryOne(
        `
        SELECT ${SELECT_FIELDS}
        FROM ${table}
        WHERE public_id = ?
        ${activeOnly ? 'AND is_active = 1' : ''}
        `,
        [assertPublicId(publicId)],
        executor,
    );

    return mapTemplate(row);
}

export async function findTemplateByIdentity(
    {
        kind,
        code,
        channel,
        locale,
        activeOnly = true,
    },
    executor,
) {
    const table = resolveTable(kind);

    if (typeof activeOnly !== 'boolean') {
        throw new TypeError('Invalid template activity filter.');
    }

    const row = await queryOne(
        `
        SELECT ${SELECT_FIELDS}
        FROM ${table}
        WHERE BINARY code = ?
          AND BINARY channel = ?
          AND BINARY locale = ?
          ${activeOnly ? 'AND is_active = 1' : ''}
        `,
        [
            assertTemplateCode(code),
            assertCommunicationChannel(channel),
            normalizeCommunicationLocale(locale),
        ],
        executor,
    );

    return mapTemplate(row);
}

export async function listActiveTemplateLocales(
    {
        kind,
        code,
        channel,
    },
    executor,
) {
    const table = resolveTable(kind);

    const rows = await queryRows(
        `
        SELECT locale
        FROM ${table}
        WHERE BINARY code = ?
          AND BINARY channel = ?
          AND is_active = 1
        ORDER BY locale ASC
        `,
        [
            assertTemplateCode(code),
            assertCommunicationChannel(channel),
        ],
        executor,
    );

    return Object.freeze(
        [...new Set(
            rows.map((row) =>
                normalizeCommunicationLocale(row.locale),
            ),
        )],
    );
}

export async function listTemplateRows(
    {
        kind,
        channel = null,
        code = null,
        activeOnly = true,
        limit = 25,
        afterId = null,
    },
    executor,
) {
    const table = resolveTable(kind);

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        typeof activeOnly !== 'boolean'
    ) {
        throw new TypeError('Invalid template list options.');
    }

    const conditions = ['1 = 1'];
    const parameters = [];

    if (activeOnly) {
        conditions.push('is_active = 1');
    }

    if (channel !== null) {
        conditions.push('BINARY channel = ?');
        parameters.push(assertCommunicationChannel(channel));
    }

    if (code !== null) {
        conditions.push('BINARY code = ?');
        parameters.push(assertTemplateCode(code));
    }

    if (afterId !== null) {
        if (
            typeof afterId !== 'string' ||
            !/^[1-9][0-9]{0,19}$/.test(afterId) ||
            BigInt(afterId) > 18446744073709551615n
        ) {
            throw new TypeError('Invalid template cursor.');
        }

        conditions.push('id > CAST(? AS UNSIGNED)');
        parameters.push(afterId);
    }

    parameters.push(limit + 1);

    const rows = await queryRows(
        `
        SELECT ${SELECT_FIELDS}
        FROM ${table}
        WHERE ${conditions.join(' AND ')}
        ORDER BY id ASC
        LIMIT ?
        `,
        parameters,
        executor,
    );

    const items = rows.slice(0, limit).map(mapTemplate);
    const hasMore = rows.length > limit;

    return Object.freeze({
        items: Object.freeze(items),
        hasMore,
        nextInternalId:
            hasMore && items.length > 0
                ? items[items.length - 1].internalId
                : null,
    });
}
