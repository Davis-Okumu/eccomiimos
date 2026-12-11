import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    randomUUID,
    queryOne,
    executeMutation,
    withTransaction,
    required,
    invalid,
    audit,
} from '../construction/construction.shared.js';

import {
    lockProject,
} from '../projects/project.repository.js';

export function saveMilestone(input, auth, publicId = null) {
    return withTransaction(async connection => {
        const project = required(await lockProject(
            input.projectPublicId,
            connection,
        ));

        if (['completed', 'cancelled'].includes(project.status)) {
            invalid('projectPublicId');
        }

        const id = publicId ?? randomUUID();

        if (publicId) {
            required(await queryOne(
                `SELECT id FROM milestones
                 WHERE public_id = ?
                   AND project_id = ?
                 FOR UPDATE`,
                [id, project.id],
                connection,
            ));
        }

        const weights = await queryOne(
            `SELECT COALESCE(SUM(weight_percent), 0) AS total
             FROM milestones
             WHERE project_id = ?
               AND public_id <> ?`,
            [project.id, id],
            connection,
        );

        if (
            Number(weights.total) + input.weightPercent >
            100.000001
        ) {
            invalid('weightPercent');
        }

        const values = [
            input.name,
            input.description ?? null,
            input.sequenceNumber,
            input.weightPercent,
            input.startDate ?? null,
            input.dueDate ?? null,
        ];

        if (publicId) {
            await executeMutation(
                `UPDATE milestones SET
                    name = ?, description = ?,
                    sequence_number = ?, weight_percent = ?,
                    start_date = ?, due_date = ?,
                    row_version = row_version + 1
                 WHERE public_id = ?`,
                [...values, id],
                connection,
            );
        } else {
            await executeMutation(
                `INSERT INTO milestones (
                    name, description,
                    sequence_number, weight_percent,
                    start_date, due_date,
                    public_id, project_id
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [...values, id, project.id],
                connection,
            );
        }

        await audit(
            connection, auth, 'milestones', id,
            publicId ? 'update' : 'create',
        );

        return { publicId: id };
    });
}

export function updateMilestoneProgress(
    publicId,
    progressPercent,
    auth,
) {
    return withTransaction(async connection => {
        const owner = required(await queryOne(
            `SELECT p.public_id AS projectPublicId
             FROM milestones m
             JOIN projects p ON p.id = m.project_id
             WHERE m.public_id = ?`,
            [publicId],
            connection,
        ));

        const project = required(await lockProject(
            owner.projectPublicId,
            connection,
        ));

        if (['completed', 'cancelled'].includes(project.status)) {
            invalid('progressPercent');
        }

        const previousMilestone = required(await queryOne(
            `SELECT
                id,
                progress_percent AS progressPercent,
                status,
                CAST(row_version AS CHAR) AS rowVersion
             FROM milestones
             WHERE public_id = ? AND project_id = ?
             FOR UPDATE`,
            [publicId, project.id],
            connection,
        ));

        const status = progressPercent === 100
            ? 'completed'
            : progressPercent > 0
                ? 'in_progress'
                : 'pending';

        await executeMutation(
            `UPDATE milestones SET
                progress_percent = ?,
                status = ?,
                completed_at = CASE
                    WHEN ? = 'completed'
                    THEN COALESCE(
                        completed_at, UTC_TIMESTAMP(6)
                    )
                    ELSE NULL
                END,
                row_version = row_version + 1
             WHERE public_id = ?`,
            [progressPercent, status, status, publicId],
            connection,
        );

        await audit(
            connection, auth, 'milestones', publicId, 'update',
        );

        if (
            project.clientId !== null &&
            (
                Number(previousMilestone.progressPercent) !==
                    Number(progressPercent) ||
                previousMilestone.status !== status
            )
        ) {
            await publishBusinessNotification({
                eventName:
                    BUSINESS_NOTIFICATION_EVENTS.MILESTONE_UPDATED,

                clientId: project.clientId,
                subjectPublicId: publicId,

                occurrence: `progress-${(
                    BigInt(previousMilestone.rowVersion) + 1n
                ).toString()}`,
            }, connection);
        }

        return { publicId, progressPercent, status };
    });
}
