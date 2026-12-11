import {
    queryRows,
    queryOne,
    paginate,
    required,
} from '../construction/construction.shared.js';

const publicFields = `
    p.public_id AS publicId,
    p.name,
    p.slug,
    p.description,
    p.project_type AS projectType,
    p.status,
    p.progress_percent AS progressPercent,
    p.is_featured AS isFeatured,
    p.published_at AS publishedAt
`;

const privateFields = `
    ${publicFields},
    p.reference,
    p.visibility,
    p.currency,
    p.approved_budget AS approvedBudget,
    p.planned_start_date AS plannedStartDate,
    p.planned_end_date AS plannedEndDate,
    p.actual_start_date AS actualStartDate,
    p.actual_end_date AS actualEndDate,
    p.site_address AS siteAddress,
    p.row_version AS rowVersion
`;

const publishedCondition = `
    p.visibility = 'public'
    AND p.published_at <= UTC_TIMESTAMP(6)
    AND p.status IN ('planned', 'in_progress', 'on_hold', 'completed')
`;

export function listProjects(
    query,
    { publicOnly = true, clientId = null } = {},
) {
    const conditions = ['p.archived_at IS NULL'];
    const parameters = [];

    if (publicOnly) {
        conditions.push(publishedCondition);
    }

    if (clientId !== null) {
        conditions.push('p.client_id = ?');
        parameters.push(clientId);
    }

    if (query.status) {
        conditions.push('p.status = ?');
        parameters.push(query.status);
    }

    if (query.featured !== undefined) {
        conditions.push('p.is_featured = ?');
        parameters.push(Number(query.featured === 'true'));
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    return paginate(
        `SELECT ${publicOnly ? publicFields : privateFields}
         FROM projects p ${where}
         ORDER BY p.is_featured DESC, p.id DESC`,
        `SELECT COUNT(*) AS total FROM projects p ${where}`,
        parameters,
        query,
    );
}

export async function findProject(
    identifier,
    { publicOnly = true, clientId = null } = {},
    connection,
) {
    const parameters = [identifier];

    if (clientId !== null) {
        parameters.push(clientId);
    }

    const project = required(await queryOne(
        `SELECT ${publicOnly ? publicFields : privateFields}
         FROM projects p
         WHERE ${publicOnly ? 'p.slug' : 'p.public_id'} = ?
           AND p.archived_at IS NULL
           ${publicOnly ? `AND ${publishedCondition}` : ''}
           ${clientId !== null ? 'AND p.client_id = ?' : ''}`,
        parameters,
        connection,
    ));

    const restricted = publicOnly || clientId !== null;

    const gallery = await queryRows(
        `SELECT pm.public_id AS publicId,
                m.public_id AS mediaPublicId,
                pm.media_role AS mediaRole,
                pm.caption,
                pm.visibility,
                pm.sort_order AS sortOrder
         FROM project_media pm
         JOIN projects p ON p.id = pm.project_id
         JOIN media m ON m.id = pm.media_id
         WHERE p.public_id = ?
           AND m.status = 'active'
           AND m.archived_at IS NULL
           AND m.uploaded_by_client_id IS NULL
           AND m.storage_provider = 'local'
           AND m.mime_type IN (
               'image/jpeg', 'image/png', 'image/webp'
           )
           ${restricted ? `
               AND pm.visibility = 'public'
               AND m.visibility = 'public'
           ` : ''}
         ORDER BY pm.sort_order, pm.id`,
        [project.publicId],
        connection,
    );

    const progressUpdates = await queryRows(
        `SELECT u.public_id AS publicId,
                u.title, u.description,
                u.progress_percent AS progressPercent,
                u.visibility,
                u.published_at AS publishedAt,
                u.created_at AS createdAt
         FROM project_progress_updates u
         JOIN projects p ON p.id = u.project_id
         WHERE p.public_id = ?
         ${publicOnly ? `
             AND u.visibility = 'public'
             AND u.published_at <= UTC_TIMESTAMP(6)
         ` : ''}
         ORDER BY u.id DESC
         LIMIT 100`,
        [project.publicId],
        connection,
    );

    return { ...project, gallery, progressUpdates };
}

export function lockProject(publicId, connection) {
    return queryOne(
        `SELECT id, status, client_id AS clientId,
                progress_percent AS progressPercent
         FROM projects
         WHERE public_id = ?
           AND archived_at IS NULL
         FOR UPDATE`,
        [publicId],
        connection,
    );
}
