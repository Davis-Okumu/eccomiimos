import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    relationshipDefinition,
} from './document-relationship.policy.js';

function requireExecutor(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'A document transaction is required.',
        );
    }
}

export async function lockRelationshipDocument(
    publicId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id AS publicId,
            CAST(client_id AS CHAR) AS clientId,
            CAST(property_id AS CHAR) AS propertyId,
            CAST(project_id AS CHAR) AS projectId,
            CAST(contract_id AS CHAR) AS contractId,
            CAST(row_version AS CHAR) AS rowVersion,
            visibility,
            status,
            archived_at AS archivedAt
         FROM documents
         WHERE public_id = ?
           AND visibility = 'private'
           AND archived_at IS NULL
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function lockRelationshipTarget(
    type,
    publicId,
    executor,
) {
    requireExecutor(executor);

    const definition =
        relationshipDefinition(type);

    const ownershipProjection = definition.owned
        ? 'CAST(client_id AS CHAR) AS clientId'
        : 'NULL AS clientId';

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id AS publicId,
            ${ownershipProjection}
         FROM ${definition.table}
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function findRelationship(
    type,
    documentId,
    targetId,
    executor,
) {
    requireExecutor(executor);

    const definition =
        relationshipDefinition(type);

    return queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM ${definition.linkTable}
         WHERE document_id = ?
           AND ${definition.foreignKey} = ?
         FOR UPDATE`,
        [documentId, targetId],
        executor,
    );
}

export async function insertRelationship({
    type,
    documentId,
    targetId,
    documentRole,
}, executor) {
    requireExecutor(executor);

    const definition =
        relationshipDefinition(type);

    if (definition.documentRole) {
        return executeMutation(
            `INSERT INTO ${definition.linkTable} (
                document_id,
                ${definition.foreignKey},
                document_role
             ) VALUES (?, ?, ?)`,
            [documentId, targetId, documentRole],
            executor,
        );
    }

    return executeMutation(
        `INSERT INTO ${definition.linkTable} (
            document_id,
            ${definition.foreignKey}
         ) VALUES (?, ?)`,
        [documentId, targetId],
        executor,
    );
}

export async function removeRelationship({
    type,
    documentId,
    targetId,
}, executor) {
    requireExecutor(executor);

    const definition =
        relationshipDefinition(type);

    return executeMutation(
        `DELETE FROM ${definition.linkTable}
         WHERE document_id = ?
           AND ${definition.foreignKey} = ?`,
        [documentId, targetId],
        executor,
    );
}

export async function bumpRelationshipVersion(
    documentId,
    rowVersion,
    executor,
) {
    requireExecutor(executor);

    return executeMutation(
        `UPDATE documents
         SET row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND archived_at IS NULL
           AND visibility = 'private'`,
        [documentId, rowVersion],
        executor,
    );
}

export async function listRelationships({
    type,
    documentId,
    page,
    limit,
}, executor) {
    requireExecutor(executor);

    const definition =
        relationshipDefinition(type);

    const roleProjection = definition.documentRole
        ? 'l.document_role AS documentRole'
        : 'NULL AS documentRole';

    const rows = await queryRows(
        `SELECT
            t.public_id AS targetPublicId,
            ${roleProjection},
            l.created_at AS createdAt
         FROM ${definition.linkTable} l
         JOIN ${definition.table} t
           ON t.id = l.${definition.foreignKey}
         WHERE l.document_id = ?
         ORDER BY l.id DESC
         LIMIT ? OFFSET ?`,
        [
            documentId,
            limit,
            (page - 1) * limit,
        ],
        executor,
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         FROM ${definition.linkTable}
         WHERE document_id = ?`,
        [documentId],
        executor,
    );

    const total = Number(count?.total ?? 0);

    return {
        items: rows.map(row => ({
            ...row,
            type,
        })),

        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}
