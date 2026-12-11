import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/index.js';

const fields = `
    public_id AS publicId,
    first_name AS firstName,
    last_name AS lastName,
    email,
    phone,
    client_type AS clientType,
    company_name AS companyName,
    status,
    registration_source AS registrationSource,
    row_version AS rowVersion,
    created_at AS createdAt,
    updated_at AS updatedAt
`;

export async function listClients({
    search = '',
    status,
    limit = 20,
    offset = 0,
}) {
    const conditions = ['archived_at IS NULL'];
    const parameters = [];

    if (status) {
        conditions.push('status = ?');
        parameters.push(status);
    }

    if (search) {
        conditions.push(`(
            LOCATE(?, first_name) > 0
            OR LOCATE(?, last_name) > 0
            OR LOCATE(?, email) > 0
            OR LOCATE(?, phone) > 0
            OR LOCATE(?, company_name) > 0
        )`);

        parameters.push(
            search, search, search, search, search,
        );
    }

    const where = conditions.join(' AND ');

    const items = await queryRows(
        `SELECT ${fields}
         FROM clients
         WHERE ${where}
         ORDER BY id DESC
         LIMIT ? OFFSET ?`,
        [...parameters, limit, offset],
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         FROM clients
         WHERE ${where}`,
        parameters,
    );

    return {
        items,
        total: Number(count.total),
    };
}

export function findClient(publicId, executor) {
    return queryOne(
        `SELECT ${fields}
         FROM clients
         WHERE public_id = ?
           AND archived_at IS NULL`,
        [publicId],
        executor,
    );
}

export async function insertClient(
    input,
    administratorId,
    executor,
) {
    const publicId = randomUUID();

    await executeMutation(
        `INSERT INTO clients (
            public_id,
            first_name,
            last_name,
            email,
            phone,
            client_type,
            company_name,
            registration_source,
            status,
            created_by_admin_id
         )
         VALUES (
            ?, ?, ?, ?, ?, ?, ?,
            'administrator', 'pending', ?
         )`,
        [
            publicId,
            input.firstName,
            input.lastName,
            input.email,
            input.phone ?? null,
            input.clientType,
            input.companyName ?? null,
            administratorId,
        ],
        executor,
    );

    return findClient(publicId, executor);
}

export function findOwnClient(actorId) {
    return queryOne(
        `SELECT ${fields}
         FROM clients
         WHERE id = ?
           AND status = 'active'
           AND archived_at IS NULL`,
        [actorId],
    );
}
