import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    randomUUID,
    reference,
    queryOne,
    executeMutation,
    withTransaction,
    required,
    invalid,
    audit,
    resolvePublicMedia,
} from '../construction/construction.shared.js';

import {
    findProject,
    lockProject,
} from './project.repository.js';

const adminView = { publicOnly: false };

const transitions = {
    draft: ['planned', 'cancelled'],
    planned: ['in_progress', 'cancelled'],
    in_progress: ['on_hold', 'completed', 'cancelled'],
    on_hold: ['in_progress', 'cancelled'],
    completed: [],
    cancelled: [],
};

export function saveProject(input, auth, publicId = null) {
    return withTransaction(async connection => {
        const id = publicId ?? randomUUID();

        if (publicId) {
            required(await lockProject(id, connection));
        }

        const client = input.clientPublicId
            ? required(await queryOne(
                `SELECT id FROM clients
                 WHERE public_id = ?
                   AND archived_at IS NULL`,
                [input.clientPublicId],
                connection,
            ))
            : null;

        const service = input.servicePublicId
            ? required(await queryOne(
                `SELECT id FROM services
                 WHERE public_id = ?
                   AND archived_at IS NULL`,
                [input.servicePublicId],
                connection,
            ))
            : null;

        const request = input.constructionRequestPublicId
            ? required(await queryOne(
                `SELECT id, client_id AS clientId,
                        service_id AS serviceId, status
                 FROM construction_requests
                 WHERE public_id = ?
                 FOR UPDATE`,
                [input.constructionRequestPublicId],
                connection,
            ))
            : null;

        if (request) {
            if (request.status !== 'accepted') {
                invalid('constructionRequestPublicId');
            }

            if (
                request.clientId !== null &&
                String(request.clientId) !== String(client?.id)
            ) {
                invalid('clientPublicId');
            }

            if (
                service &&
                String(service.id) !== String(request.serviceId)
            ) {
                invalid('servicePublicId');
            }
        }

        const values = [
            input.name,
            input.slug,
            input.description ?? null,
            input.projectType,
            client?.id ?? null,
            service?.id ?? request?.serviceId ?? null,
            request?.id ?? null,
            input.approvedBudget,
            input.currency,
            input.plannedStartDate ?? null,
            input.plannedEndDate ?? null,
            input.siteAddress ?? null,
            Number(input.isFeatured),
        ];

        if (publicId) {
            await executeMutation(
                `UPDATE projects SET
                    name = ?, slug = ?, description = ?,
                    project_type = ?, client_id = ?,
                    service_id = ?, construction_request_id = ?,
                    approved_budget = ?, currency = ?,
                    planned_start_date = ?, planned_end_date = ?,
                    site_address = ?, is_featured = ?,
                    row_version = row_version + 1
                 WHERE public_id = ?`,
                [...values, id],
                connection,
            );
        } else {
            await executeMutation(
                `INSERT INTO projects (
                    name, slug, description,
                    project_type, client_id,
                    service_id, construction_request_id,
                    approved_budget, currency,
                    planned_start_date, planned_end_date,
                    site_address, is_featured,
                    public_id, reference, manager_admin_id
                 ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?, ?
                 )`,
                [...values, id, reference('PRJ'), auth.actorId],
                connection,
            );
        }

        await audit(
            connection, auth, 'projects', id,
            publicId ? 'update' : 'create',
        );

        return findProject(id, adminView, connection);
    });
}

export function setProjectStatus(publicId, status, auth) {
    return withTransaction(async connection => {
        const current = required(
            await lockProject(publicId, connection)
        );

        if (current.status === status) {
            return findProject(publicId, adminView, connection);
        }

        if (!transitions[current.status]?.includes(status)) {
            invalid('status');
        }

        if (
            status === 'completed' &&
            Number(current.progressPercent) !== 100
        ) {
            invalid('progressPercent');
        }

        await executeMutation(
            `UPDATE projects SET
                status = ?,
                actual_start_date = CASE
                    WHEN ? = 'in_progress'
                    THEN COALESCE(actual_start_date, UTC_DATE())
                    ELSE actual_start_date
                END,
                actual_end_date = CASE
                    WHEN ? = 'completed' THEN UTC_DATE()
                    ELSE actual_end_date
                END,
                visibility = CASE
                    WHEN ? = 'cancelled' THEN 'private'
                    ELSE visibility
                END,
                published_at = CASE
                    WHEN ? = 'cancelled' THEN NULL
                    ELSE published_at
                END,
                row_version = row_version + 1
             WHERE id = ?`,
            [
                status, status, status,
                status, status, current.id,
            ],
            connection,
        );

        await audit(
            connection, auth, 'projects', publicId, 'update',
        );

        if (current.clientId !== null) {
            const revision = required(await queryOne(
                `SELECT CAST(row_version AS CHAR) AS revision
                 FROM projects
                 WHERE id = ?`,
                [current.id],
                connection,
            ));

            await publishBusinessNotification({
                eventName:
                    BUSINESS_NOTIFICATION_EVENTS.PROJECT_UPDATED,

                clientId: current.clientId,
                subjectPublicId: publicId,
                occurrence: `status-${revision.revision}`,
            }, connection);
        }

        return findProject(publicId, adminView, connection);
    });
}

export function publishProject(publicId, published, auth) {
    return withTransaction(async connection => {
        const current = required(
            await lockProject(publicId, connection)
        );

        if (
            published &&
            !['planned', 'in_progress', 'on_hold', 'completed']
                .includes(current.status)
        ) {
            invalid('published');
        }

        await executeMutation(
            `UPDATE projects SET
                visibility = ?,
                published_at = ${
                    published ? 'UTC_TIMESTAMP(6)' : 'NULL'
                },
                row_version = row_version + 1
             WHERE id = ?`,
            [published ? 'public' : 'private', current.id],
            connection,
        );

        await audit(
            connection, auth, 'projects', publicId, 'publish',
        );

        return findProject(publicId, adminView, connection);
    });
}

export function addProgress(publicId, input, auth) {
    return withTransaction(async connection => {
        const project = required(
            await lockProject(publicId, connection)
        );

        if (!['in_progress', 'on_hold'].includes(project.status)) {
            invalid('status');
        }

        const updateId = randomUUID();

        await executeMutation(
            `INSERT INTO project_progress_updates (
                public_id, project_id, author_admin_id,
                title, description, progress_percent,
                visibility, published_at
             ) VALUES (
                ?, ?, ?, ?, ?, ?, ?,
                ${input.visibility === 'public'
                    ? 'UTC_TIMESTAMP(6)' : 'NULL'}
             )`,
            [
                updateId,
                project.id,
                auth.actorId,
                input.title,
                input.description,
                input.progressPercent,
                input.visibility,
            ],
            connection,
        );

        await executeMutation(
            `UPDATE projects
             SET progress_percent = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [input.progressPercent, project.id],
            connection,
        );

        await audit(
            connection, auth, 'projects', publicId, 'update',
        );

        // Internal progress notes must not trigger customer-facing
        // notifications. Only explicitly public progress updates qualify.
        if (
            project.clientId !== null &&
            input.visibility === 'public'
        ) {
            await publishBusinessNotification({
                eventName:
                    BUSINESS_NOTIFICATION_EVENTS.PROJECT_UPDATED,

                clientId: project.clientId,
                subjectPublicId: publicId,
                occurrence: `progress-${updateId}`,
            }, connection);
        }

        return {
            publicId: updateId,
            progressPercent: input.progressPercent,
        };
    });
}

export function addGalleryMedia(publicId, input, auth) {
    return withTransaction(async connection => {
        const project = required(
            await lockProject(publicId, connection)
        );

        const media = await resolvePublicMedia(
            input.mediaPublicId,
            connection,
        );

        const galleryId = randomUUID();

        await executeMutation(
            `INSERT INTO project_media (
                public_id, project_id, media_id,
                media_role, caption, visibility, sort_order
             ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                galleryId,
                project.id,
                media.id,
                input.mediaRole,
                input.caption ?? null,
                input.visibility,
                input.sortOrder,
            ],
            connection,
        );

        await audit(
            connection, auth, 'projects', publicId, 'update',
        );

        return { publicId: galleryId };
    });
}

export function removeGalleryMedia(publicId, mediaId, auth) {
    return withTransaction(async connection => {
        const project = required(
            await lockProject(publicId, connection)
        );

        const result = await executeMutation(
            `DELETE FROM project_media
             WHERE project_id = ? AND public_id = ?`,
            [project.id, mediaId],
            connection,
        );

        required(result.affectedRows === 1 ? result : null);

        await audit(
            connection, auth, 'projects', publicId, 'update',
        );

        return { publicId: mediaId, removed: true };
    });
}

export function archiveProject(publicId, auth) {
    return withTransaction(async connection => {
        const project = required(
            await lockProject(publicId, connection)
        );

        if (
            !['draft', 'completed', 'cancelled']
                .includes(project.status)
        ) {
            invalid('status');
        }

        await executeMutation(
            `UPDATE projects SET
                archived_at = UTC_TIMESTAMP(6),
                published_at = NULL,
                visibility = 'private',
                row_version = row_version + 1
             WHERE id = ?`,
            [project.id],
            connection,
        );

        await audit(
            connection, auth, 'projects', publicId, 'archive',
        );

        return { publicId, archived: true };
    });
}
