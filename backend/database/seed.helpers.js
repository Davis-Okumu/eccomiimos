import { randomUUID } from 'node:crypto';

const IDENTIFIER = /^[a-z][a-z0-9_]{0,63}$/;

function identifier(value) {
    if (
        typeof value !== 'string' ||
        !IDENTIFIER.test(value)
    ) {
        throw new Error('Invalid seed identifier.');
    }

    return `\`${value}\``;
}

function criteria(where) {
    const entries = Object.entries(where);

    if (
        entries.length === 0 ||
        entries.some(([, value]) =>
            value === null || value === undefined
        )
    ) {
        throw new Error('Invalid seed lookup criteria.');
    }

    return {
        sql: entries
            .map(([key]) => `${identifier(key)} = ?`)
            .join(' AND '),

        values: entries.map(([, value]) => value),
    };
}

export function slug(value) {
    return String(value)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

export function label(value) {
    return String(value)
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, character =>
            character.toUpperCase()
        );
}

export async function findSeedRow(
    connection,
    table,
    where,
) {
    const filter = criteria(where);

    const [rows] = await connection.execute(
        `SELECT * FROM ${identifier(table)}
         WHERE ${filter.sql}
         LIMIT 2`,
        filter.values,
    );

    if (rows.length > 1) {
        throw new Error('Ambiguous seed lookup.');
    }

    return rows[0] ?? null;
}

export async function requireSeedRow(
    connection,
    table,
    where,
) {
    const row = await findSeedRow(
        connection,
        table,
        where,
    );

    if (!row) {
        throw new Error(
            `Required seed dependency missing: ${table}`,
        );
    }

    return row;
}

export async function ensureSeedRow(
    connection,
    table,
    where,
    data = {},
    { publicId = true } = {},
) {
    const existing = await findSeedRow(
        connection,
        table,
        where,
    );

    // Existing administrator-managed values are preserved.
    if (existing) {
        return existing;
    }

    const record = {
        ...data,
        ...where,
    };

    if (publicId) {
        record.public_id = randomUUID();
    }

    const columns = Object.keys(record);
    const values = Object.values(record);

    if (values.some(value => value === undefined)) {
        throw new Error('Undefined seed value.');
    }

    await connection.execute(
        `INSERT INTO ${identifier(table)}
         (${columns.map(identifier).join(', ')})
         VALUES (${columns.map(() => '?').join(', ')})`,
        values,
    );

    return requireSeedRow(
        connection,
        table,
        where,
    );
}

export async function seedNamedRows(
    connection,
    table,
    names,
    extra = {},
) {
    for (const name of names) {
        await ensureSeedRow(
            connection,
            table,
            { slug: slug(name) },
            { name, ...extra },
        );
    }
}

export async function seedCodeRows(
    connection,
    table,
    codes,
    extra = {},
) {
    for (const code of codes) {
        await ensureSeedRow(
            connection,
            table,
            { code },
            { name: label(code), ...extra },
        );
    }
}
