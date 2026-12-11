import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

const definitions = Object.freeze({
    property_type: Object.freeze({
        table: 'property_types',
        fields: `
            c.public_id, c.name, c.slug,
            c.description, c.icon, c.sort_order,
            c.is_active, c.created_at, c.updated_at,
            parent.public_id AS parent_public_id
        `,
        joins: `
            LEFT JOIN property_types parent
                ON parent.id = c.parent_id
        `,
        order: 'c.sort_order, c.name, c.id',
    }),

    amenity_category: Object.freeze({
        table: 'amenity_categories',
        fields: `
            c.public_id, c.name, c.slug,
            c.sort_order, c.is_active,
            c.created_at, c.updated_at
        `,
        joins: '',
        order: 'c.sort_order, c.name, c.id',
    }),

    amenity: Object.freeze({
        table: 'amenities',
        fields: `
            c.public_id, c.name, c.slug,
            c.description, c.icon, c.is_active,
            c.created_at, c.updated_at,
            category.public_id AS category_public_id,
            category.name AS category_name
        `,
        joins: `
            JOIN amenity_categories category
                ON category.id = c.category_id
        `,
        order: 'category.sort_order, c.name, c.id',
    }),
});

function definition(kind) {
    if (!Object.hasOwn(definitions, kind)) {
        throw new TypeError('Unsupported catalogue kind.');
    }

    return definitions[kind];
}

function requireExecutor(executor) {
    if (!executor || typeof executor.execute !== 'function') {
        throw new TypeError('Transaction executor required.');
    }
}

function assertOne(result) {
    if (result.affectedRows !== 1) {
        throw new Error('Expected one affected row.');
    }
}

function metadata(kind, input) {
    const values = {
        name: input.name,
        slug: input.slug,
    };

    if (kind !== 'amenity_category') {
        values.description = input.description;
        values.icon = input.icon;
    }

    if (kind !== 'amenity') {
        values.sort_order = input.sortOrder;
    }

    return values;
}

export async function listCatalogueEntries(
    kind,
    filters,
    executor,
) {
    const config = definition(kind);
    const clauses = ['1 = 1'];
    const parameters = [];

    if (filters.active !== 'all') {
        clauses.push('c.is_active = ?');

        parameters.push(
            filters.active === 'active' ? 1 : 0,
        );
    }

    if (filters.search) {
        const escaped = filters.search.replace(
            /[!%_]/g,
            '!$&',
        );

        clauses.push(`(
            c.name LIKE ? ESCAPE '!'
            OR c.slug LIKE ? ESCAPE '!'
        )`);

        parameters.push(
            `%${escaped}%`,
            `%${escaped}%`,
        );
    }

    const where = clauses.join(' AND ');
    const offset = (filters.page - 1) * filters.limit;

    const items = await queryRows(
        `SELECT ${config.fields}
         FROM ${config.table} c
         ${config.joins}
         WHERE ${where}
         ORDER BY ${config.order}
         LIMIT ? OFFSET ?`,
        [...parameters, filters.limit, offset],
        executor,
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         FROM ${config.table} c
         ${config.joins}
         WHERE ${where}`,
        parameters,
        executor,
    );

    const total = Number(count.total);

    return {
        items,
        pagination: {
            page: filters.page,
            limit: filters.limit,
            total,
            totalPages: Math.ceil(total / filters.limit),
        },
    };
}

export function findCatalogueEntry(
    kind,
    publicId,
    executor,
) {
    const config = definition(kind);

    return queryOne(
        `SELECT ${config.fields}
         FROM ${config.table} c
         ${config.joins}
         WHERE c.public_id = ?`,
        [publicId],
        executor,
    );
}

export function lockCatalogueEntry(
    kind,
    publicId,
    executor,
) {
    requireExecutor(executor);

    const config = definition(kind);

    return queryOne(
        `SELECT CAST(id AS CHAR) AS id,
                public_id, is_active
         FROM ${config.table}
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function insertCatalogueEntry(
    kind,
    input,
    relationId,
    executor,
) {
    requireExecutor(executor);

    const config = definition(kind);
    const publicId = randomUUID();

    const values = {
        public_id: publicId,
        ...metadata(kind, input),
        is_active: 1,
    };

    if (kind === 'property_type') {
        values.parent_id = relationId;
    }

    if (kind === 'amenity') {
        if (relationId === null) {
            throw new TypeError('Amenity category required.');
        }

        values.category_id = relationId;
    }

    const columns = Object.keys(values);

    assertOne(await executeMutation(
        `INSERT INTO ${config.table}
            (${columns.join(', ')})
         VALUES (${columns.map(() => '?').join(', ')})`,
        Object.values(values),
        executor,
    ));

    return publicId;
}

export async function updateCatalogueMetadata(
    kind,
    internalId,
    input,
    executor,
) {
    requireExecutor(executor);

    const config = definition(kind);
    const values = metadata(kind, input);

    const assignments = Object.keys(values)
        .map((column) => `${column} = ?`)
        .join(', ');

    const result = await executeMutation(
        `UPDATE ${config.table}
         SET ${assignments}
         WHERE id = ?`,
        [...Object.values(values), internalId],
        executor,
    );

    if (result.affectedRows > 1) {
        throw new Error('Unexpected catalogue mutation count.');
    }
}
