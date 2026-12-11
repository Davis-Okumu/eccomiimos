import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/index.js';

const projection = `
    public_id,
    name,
    filters_json,
    notifications_enabled,
    last_notified_at,
    is_active,
    created_at,
    updated_at
`;

function requireExecutor(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

function assertOne(result) {
    if (result.affectedRows !== 1) {
        throw new Error(
            'Expected exactly one saved search mutation.',
        );
    }
}

export async function countActiveSavedSearches(
    clientId,
    executor,
) {
    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM saved_property_searches
         WHERE client_id = ?
           AND is_active = 1`,
        [clientId],
        executor,
    );

    return Number(row.total);
}

export function findSavedSearch(
    clientId,
    publicId,
    executor,
) {
    return queryOne(
        `SELECT ${projection}
         FROM saved_property_searches
         WHERE client_id = ?
           AND public_id = ?
           AND is_active = 1`,
        [clientId, publicId],
        executor,
    );
}

export function lockSavedSearch(
    clientId,
    publicId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT ${projection}
         FROM saved_property_searches
         WHERE client_id = ?
           AND public_id = ?
           AND is_active = 1
         FOR UPDATE`,
        [clientId, publicId],
        executor,
    );
}

export async function listSavedSearches(
    clientId,
    pagination,
    executor,
) {
    const { page, limit } = pagination;
    const offset = (page - 1) * limit;

    const items = await queryRows(
        `SELECT ${projection}
         FROM saved_property_searches
         WHERE client_id = ?
           AND is_active = 1
         ORDER BY updated_at DESC, id DESC
         LIMIT ? OFFSET ?`,
        [clientId, limit, offset],
        executor,
    );

    const total = await countActiveSavedSearches(
        clientId,
        executor,
    );

    return {
        items,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

export async function insertSavedSearch(
    clientId,
    input,
    executor,
) {
    requireExecutor(executor);

    const publicId = randomUUID();

    assertOne(await executeMutation(
        `INSERT INTO saved_property_searches (
            public_id,
            client_id,
            name,
            filters_json,
            notifications_enabled,
            is_active
         )
         VALUES (?, ?, ?, ?, ?, 1)`,
        [
            publicId,
            clientId,
            input.name,
            JSON.stringify(input.filters),
            Number(input.notificationsEnabled),
        ],
        executor,
    ));

    return publicId;
}

export async function replaceSavedSearch(
    clientId,
    publicId,
    input,
    executor,
) {
    requireExecutor(executor);

    assertOne(await executeMutation(
        `UPDATE saved_property_searches
         SET name = ?,
             filters_json = ?,
             notifications_enabled = ?,
             last_notified_at = NULL,
             updated_at = UTC_TIMESTAMP(6)
         WHERE client_id = ?
           AND public_id = ?
           AND is_active = 1`,
        [
            input.name,
            JSON.stringify(input.filters),
            Number(input.notificationsEnabled),
            clientId,
            publicId,
        ],
        executor,
    ));
}

export async function updateSavedSearchPreferences(
    clientId,
    publicId,
    enabled,
    executor,
) {
    requireExecutor(executor);

    assertOne(await executeMutation(
        `UPDATE saved_property_searches
         SET notifications_enabled = ?,
             updated_at = UTC_TIMESTAMP(6)
         WHERE client_id = ?
           AND public_id = ?
           AND is_active = 1`,
        [
            Number(enabled),
            clientId,
            publicId,
        ],
        executor,
    ));
}

export async function deactivateSavedSearch(
    clientId,
    publicId,
    executor,
) {
    requireExecutor(executor);

    assertOne(await executeMutation(
        `UPDATE saved_property_searches
         SET is_active = 0,
             notifications_enabled = 0,
             updated_at = UTC_TIMESTAMP(6)
         WHERE client_id = ?
           AND public_id = ?
           AND is_active = 1`,
        [clientId, publicId],
        executor,
    ));
}

// Internal reporting foundation. No customer identifiers,
// saved search names or individual filter data are exposed.
export async function getSavedSearchAggregateMetrics(
    executor,
) {
    const row = await queryOne(
        `SELECT
            COUNT(*) AS active_searches,
            COALESCE(SUM(
                CASE
                    WHEN notifications_enabled = 1
                    THEN 1 ELSE 0
                END
            ), 0) AS notification_preferences_enabled
         FROM saved_property_searches
         WHERE is_active = 1`,
        [],
        executor,
    );

    return {
        activeSearches: String(row.active_searches),
        notificationPreferencesEnabled:
            String(row.notification_preferences_enabled),
    };
}
