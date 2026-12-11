import {
    queryRows,
    queryOne,
} from '../../database/index.js';

const fields = `
    public_id AS publicId,
    first_name AS firstName,
    last_name AS lastName,
    email,
    phone,
    job_title AS jobTitle,
    department,
    status,
    mfa_required AS mfaRequired,
    last_login_at AS lastLoginAt,
    row_version AS rowVersion,
    created_at AS createdAt,
    updated_at AS updatedAt
`;

export async function listAdministrators({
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
        )`);

        parameters.push(search, search, search);
    }

    const where = conditions.join(' AND ');

    const items = await queryRows(
        `SELECT ${fields}
         FROM administrators
         WHERE ${where}
         ORDER BY id DESC
         LIMIT ? OFFSET ?`,
        [...parameters, limit, offset],
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         FROM administrators
         WHERE ${where}`,
        parameters,
    );

    return {
        items,
        total: Number(count.total),
    };
}

export function findAdministrator(publicId) {
    return queryOne(
        `SELECT ${fields}
         FROM administrators
         WHERE public_id = ?
           AND archived_at IS NULL`,
        [publicId],
    );
}
