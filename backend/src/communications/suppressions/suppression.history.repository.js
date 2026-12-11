import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    assertCommunicationPublicId,
    normalizeCommunicationDatabaseId,
    assertPlainRecord,
} from '../communications.policy.js';

const EVENT_TYPES = Object.freeze([
    'asserted',
    'released',
]);

const EVENT_SOURCES = Object.freeze([
    'recipient_request',
    'provider_event',
    'administrator',
    'system',
]);

const DEFAULT_LIMIT = 25;
const MAXIMUM_LIMIT = 100;

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function normalizeLimit(value = DEFAULT_LIMIT) {
    if (
        !Number.isInteger(value) ||
        value < 1 ||
        value > MAXIMUM_LIMIT
    ) {
        throw new TypeError(
            'Invalid suppression history limit.',
        );
    }

    return value;
}

function mapEvent(row) {
    if (
        !EVENT_TYPES.includes(row.event_type) ||
        !EVENT_SOURCES.includes(row.event_source)
    ) {
        throw new Error(
            'Invalid suppression history record.',
        );
    }

    return Object.freeze({
        publicId: assertCommunicationPublicId(
            row.public_id,
        ),

        eventType: row.event_type,
        eventSource: row.event_source,
        occurredAt: row.occurred_at,
        createdAt: row.created_at,
    });
}

/**
 * Internal repository operation.
 *
 * The caller must establish administrator authorization
 * before exposing the returned history.
 */
export async function listSuppressionHistory(
    input,
    connection,
) {
    requireTransaction(connection);

    assertPlainRecord(input, [
        'suppressionPublicId',
        'beforePublicId',
        'limit',
    ]);

    const suppressionPublicId =
        assertCommunicationPublicId(
            input.suppressionPublicId,
        );

    const limit = normalizeLimit(input.limit);

    const parentRows = await queryRows(
        `
        SELECT CAST(id AS CHAR) AS internal_id
        FROM communication_suppressions
        WHERE public_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [suppressionPublicId],
        connection,
    );

    if (parentRows.length === 0) {
        return null;
    }

    if (parentRows.length !== 1) {
        throw new Error(
            'Invalid suppression identity.',
        );
    }

    const suppressionId =
        normalizeCommunicationDatabaseId(
            parentRows[0].internal_id,
        );

    let cursorId = null;

    if (
        input.beforePublicId !== undefined &&
        input.beforePublicId !== null
    ) {
        const cursor = assertCommunicationPublicId(
            input.beforePublicId,
        );

        const cursorRows = await queryRows(
            `
            SELECT CAST(id AS CHAR) AS internal_id
            FROM communication_suppression_events
            WHERE suppression_id = ?
              AND public_id = ?
            LIMIT 1
            `,
            [suppressionId, cursor],
            connection,
        );

        if (cursorRows.length !== 1) {
            throw new TypeError(
                'Invalid suppression history cursor.',
            );
        }

        cursorId = normalizeCommunicationDatabaseId(
            cursorRows[0].internal_id,
        );
    }

    const parameters = [suppressionId];

    let cursorCondition = '';

    if (cursorId !== null) {
        cursorCondition = 'AND id < ?';
        parameters.push(cursorId);
    }

    parameters.push(limit + 1);

    const rows = await queryRows(
        `
        SELECT
            public_id,
            event_type,
            event_source,
            DATE_FORMAT(
                occurred_at,
                '%Y-%m-%dT%H:%i:%s.%fZ'
            ) AS occurred_at,
            DATE_FORMAT(
                created_at,
                '%Y-%m-%dT%H:%i:%s.%fZ'
            ) AS created_at
        FROM communication_suppression_events
        WHERE suppression_id = ?
        ${cursorCondition}
        ORDER BY id DESC
        LIMIT ?
        `,
        parameters,
        connection,
    );

    const hasMore = rows.length > limit;

    const items = rows
        .slice(0, limit)
        .map(mapEvent);

    return Object.freeze({
        suppressionPublicId,
        items: Object.freeze(items),
        hasMore,

        nextCursor:
            hasMore && items.length > 0
                ? items[items.length - 1].publicId
                : null,
    });
}

/**
 * Requires the parent suppression row to have been
 * locked by the caller in the same transaction.
 *
 * Unknown or mixed provenance is never considered
 * eligible for ordinary administrative release.
 */
export async function inspectAdministrativeProvenance(
    suppressionId,
    connection,
) {
    requireTransaction(connection);

    const internalId =
        normalizeCommunicationDatabaseId(
            suppressionId,
        );

    // Serialize inspection against assertion and release.
    // Keep the parent lock until the transaction completes.

    const parents = await queryRows(
        `
        SELECT CAST(id AS CHAR) AS internal_id
        FROM communication_suppressions
        WHERE id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [internalId],
        connection,
    );

    if (parents.length !== 1) {
        throw new Error(
            'Suppression identity is unavailable.',
        );
    }

    // Aggregate history in the database instead of
    // materializing the entire event ledger in Node.js.
    //
    // The enclosing management transaction must use
    // READ COMMITTED isolation.

    const rows = await queryRows(
        `
        SELECT
            CAST(COUNT(*) AS CHAR) AS event_count,

            CAST(
                COALESCE(
                    SUM(event_type = 'asserted'),
                    0
                ) AS CHAR
            ) AS assertion_count,

            CAST(
                COALESCE(
                    SUM(
                        event_type NOT IN (
                            'asserted',
                            'released'
                        )
                        OR event_source <> 'administrator'
                    ),
                    0
                ) AS CHAR
            ) AS invalid_count

        FROM communication_suppression_events
        WHERE suppression_id = ?
        `,
        [internalId],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Suppression provenance inspection failed.',
        );
    }

    const row = rows[0];

    function parseCount(value) {
        if (
            typeof value !== 'string' ||
            !/^(0|[1-9]\d*)$/.test(value)
        ) {
            throw new Error(
                'Invalid suppression history count.',
            );
        }

        const count = Number(value);

        if (
            !Number.isSafeInteger(count) ||
            count < 0
        ) {
            throw new Error(
                'Suppression history count exceeds supported range.',
            );
        }

        return count;
    }

    const eventCount = parseCount(row.event_count);

    const assertionCount =
        parseCount(row.assertion_count);

    const invalidCount =
        parseCount(row.invalid_count);

    if (
        assertionCount > eventCount ||
        invalidCount > eventCount
    ) {
        throw new Error(
            'Inconsistent suppression history.',
        );
    }

    const latestRows = await queryRows(
        `
        SELECT event_type, event_source
        FROM communication_suppression_events
        WHERE suppression_id = ?
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE
        `,
        [internalId],
        connection,
    );

    if (
        latestRows.length !==
            (eventCount > 0 ? 1 : 0)
    ) {
        throw new Error(
            'Inconsistent suppression history state.',
        );
    }

    const historyAvailable = eventCount > 0;

    const administratorOnly =
        historyAvailable &&
        invalidCount === 0;

    const latestAssertion =
        latestRows.length === 1 &&
        latestRows[0].event_type === 'asserted' &&
        latestRows[0].event_source === 'administrator';

    return Object.freeze({
        historyAvailable,
        assertionCount,
        administratorOnly,
        latestAssertion,

        eligible:
            historyAvailable &&
            administratorOnly &&
            latestAssertion &&
            assertionCount > 0,
    });
}

/**
 * Internal append-only history persistence.
 *
 * Must be called after an authorized state transition
 * and before the enclosing transaction commits.
 */
export async function appendAdministrativeReleaseEvent(
    suppressionId,
    connection,
) {
    requireTransaction(connection);

    const internalId =
        normalizeCommunicationDatabaseId(
            suppressionId,
        );

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO communication_suppression_events (
            public_id,
            suppression_id,
            event_type,
            event_source,
            occurred_at
        )
        VALUES (
            ?,
            ?,
            'released',
            'administrator',
            UTC_TIMESTAMP(6)
        )
        `,
        [publicId, internalId],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Suppression release history persistence failed.',
        );
    }

    return Object.freeze({
        publicId,
        eventType: 'released',
        eventSource: 'administrator',
    });
}

export function getSuppressionHistoryCapabilities() {
    return Object.freeze({
        transactionBoundHistory: true,
        boundedPagination: true,
        parentScopedCursor: true,
        safeHistoryProjection: true,
        provenanceInspection: true,
        appendOnlyReleaseHistory: true,

        administratorAuthorization: false,
        httpActivationReady: false,
        automaticRelease: false,
    });
}
