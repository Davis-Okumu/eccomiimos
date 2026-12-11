import {
    queryRows,
    queryOne,
    required,
} from '../construction/construction.shared.js';

export async function listMilestones(
    projectPublicId,
    clientId = null,
) {
    const parameters = [projectPublicId];

    if (clientId !== null) {
        parameters.push(clientId);
    }

    const project = required(await queryOne(
        `SELECT id
         FROM projects
         WHERE public_id = ?
           AND archived_at IS NULL
           ${clientId !== null ? 'AND client_id = ?' : ''}`,
        parameters,
    ));

    return queryRows(
        `SELECT public_id AS publicId,
                name, description,
                sequence_number AS sequenceNumber,
                weight_percent AS weightPercent,
                progress_percent AS progressPercent,
                start_date AS startDate,
                due_date AS dueDate,
                completed_at AS completedAt,
                status
         FROM milestones
         WHERE project_id = ?
         ORDER BY sequence_number`,
        [project.id],
    );
}
