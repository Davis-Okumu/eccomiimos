import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    assertAuditDatabaseId,
    assertAuditSeverity,
    normalizeAuditRequestId,
} from './audit.policy.js';

import {
    SECURITY_EVENT_POLICY,
    assertSecurityEventType,
    getSecurityEventSeverity,
    assertSecurityEventResolvable,
} from './security-event.policy.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_COLUMNS = `
    e.public_id,
    e.event_type,
    e.severity,
    e.request_id,
    administrator.public_id AS administrator_public_id,
    client.public_id AS client_public_id,
    e.resolved_at,
    e.created_at,
    e.updated_at
`;

const DETAIL_COLUMNS = `
    ${LIST_COLUMNS},
    INET6_NTOA(e.ip_address) AS ip_address,
    e.metadata_json
`;

const ACTOR_JOINS = `
    LEFT JOIN administrators administrator
        ON administrator.id = e.administrator_id
    LEFT JOIN clients client
        ON client.id = e.client_id
`;

const FILTER_FIELDS = Object.freeze([
    'eventType',
    'severity',
    'administratorId',
    'clientId',
    'requestId',
    'resolved',
    'from',
    'to',
]);

function normalizePublicId(value) {
    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid security event public identity.',
        );
    }

    return value.toLowerCase();
}

function normalizeOptionalId(value) {
    return value == null
        ? null
        : assertAuditDatabaseId(value);
}

function normalizeIpAddress(value) {
    if (value == null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        isIP(value) === 0
    ) {
        throw new TypeError('Invalid IP address.');
    }

    return value;
}

function normalizeDate(value) {
    if (value == null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
            .test(value)
    ) {
        throw new TypeError('Invalid security event date.');
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw new TypeError('Invalid security event date.');
    }

    const expected = value.replace(
        /(?:\.(\d{1,3}))?Z$/,
        (_, fraction) =>
            `.${(fraction ?? '').padEnd(3, '0')}Z`,
    );

    if (
        date.toISOString() !== expected ||
        date.getUTCFullYear() < 1000 ||
        date.getUTCFullYear() > 9999
    ) {
        throw new RangeError(
            'Invalid security event calendar date.',
        );
    }

    return date;
}

function databaseDate(date) {
    return date
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
}

function normalizePagination({
    limit = 25,
    offset = 0,
} = {}) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > SECURITY_EVENT_POLICY.maximumPageSize ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 1000000
    ) {
        throw new RangeError(
            'Invalid security event pagination.',
        );
    }

    return { limit, offset };
}

function normalizeCount(value) {
    if (
        !['number', 'string', 'bigint']
            .includes(typeof value)
    ) {
        throw new TypeError(
            'Invalid security event count.',
        );
    }

    if (
        typeof value === 'string' &&
        !/^\d+$/.test(value)
    ) {
        throw new TypeError(
            'Invalid security event count.',
        );
    }

    const count = Number(value);

    if (
        !Number.isSafeInteger(count) ||
        count < 0
    ) {
        throw new RangeError(
            'Invalid security event count.',
        );
    }

    return count;
}

/**
 * Restrict persistence to explicitly permitted metadata.
 * Never persist arbitrary request bodies or credentials.
 */
function serializeMetadata(metadata = {}) {
    if (
        !metadata ||
        typeof metadata !== 'object' ||
        Array.isArray(metadata)
    ) {
        throw new TypeError(
            'Invalid security event metadata.',
        );
    }

    const prototype = Object.getPrototypeOf(metadata);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid security event metadata prototype.',
        );
    }

    const result = Object.create(null);

    const allowedFields = [
        'reasonCode',
        'attemptCount',
        'affectedCount',
    ];

    for (const key of Object.keys(metadata)) {
        if (!allowedFields.includes(key)) {
            throw new TypeError(
                'Unsupported security event metadata field.',
            );
        }
    }

    if (metadata.reasonCode !== undefined) {
        if (
            typeof metadata.reasonCode !== 'string' ||
            !/^[A-Z][A-Z0-9_]{0,99}$/
                .test(metadata.reasonCode)
        ) {
            throw new TypeError(
                'Invalid security event reason code.',
            );
        }

        result.reasonCode = metadata.reasonCode;
    }

    for (const field of [
        'attemptCount',
        'affectedCount',
    ]) {
        if (metadata[field] !== undefined) {
            if (
                !Number.isSafeInteger(metadata[field]) ||
                metadata[field] < 0
            ) {
                throw new TypeError(
                    'Invalid security event metadata count.',
                );
            }

            result[field] = metadata[field];
        }
    }

    return JSON.stringify(result);
}

function buildWhere(filters = {}) {
    if (
        !filters ||
        typeof filters !== 'object' ||
        Array.isArray(filters)
    ) {
        throw new TypeError(
            'Invalid security event filters.',
        );
    }

    const prototype = Object.getPrototypeOf(filters);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid security event filter prototype.',
        );
    }

    for (const field of Object.keys(filters)) {
        if (!FILTER_FIELDS.includes(field)) {
            throw new TypeError(
                'Unsupported security event filter.',
            );
        }
    }

    const conditions = [];
    const parameters = [];

    function add(condition, value) {
        conditions.push(condition);
        parameters.push(value);
    }

    if (filters.eventType != null) {
        add(
            'e.event_type = ?',
            assertSecurityEventType(
                filters.eventType,
            ),
        );
    }

    if (filters.severity != null) {
        add(
            'e.severity = ?',
            assertAuditSeverity(filters.severity),
        );
    }

    if (filters.administratorId != null) {
        add(
            'e.administrator_id = ?',
            assertAuditDatabaseId(
                filters.administratorId,
            ),
        );
    }

    if (filters.clientId != null) {
        add(
            'e.client_id = ?',
            assertAuditDatabaseId(
                filters.clientId,
            ),
        );
    }

    if (filters.requestId != null) {
        add(
            'e.request_id = ?',
            normalizeAuditRequestId(
                filters.requestId,
            ),
        );
    }

    if (filters.resolved !== undefined) {
        if (typeof filters.resolved !== 'boolean') {
            throw new TypeError(
                'Invalid resolution filter.',
            );
        }

        conditions.push(
            filters.resolved
                ? 'e.resolved_at IS NOT NULL'
                : 'e.resolved_at IS NULL',
        );
    }

    const from = normalizeDate(filters.from);
    const to = normalizeDate(filters.to);

    if (from && to && from >= to) {
        throw new RangeError(
            'Invalid security event date range.',
        );
    }

    if (from) {
        add(
            'e.created_at >= ?',
            databaseDate(from),
        );
    }

    if (to) {
        add(
            'e.created_at < ?',
            databaseDate(to),
        );
    }

    return {
        sql: conditions.length
            ? `WHERE ${conditions.join(' AND ')}`
            : '',
        parameters,
    };
}

function requireTransactionConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.rollback !== 'function' ||
        typeof connection.commit !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }

    return connection;
}

/**
 * Internal event recording for administrator, customer,
 * anonymous and system-originated security events.
 *
 * Actor identities must come from trusted server context.
 * Severity is derived from the authoritative event policy.
 */
export async function insertSecurityEvent({
    eventType,
    administratorId = null,
    clientId = null,
    ipAddress = null,
    requestId = null,
    metadata = {},
}, executor) {
    const type = assertSecurityEventType(eventType);

    const severity = assertAuditSeverity(
        getSecurityEventSeverity(type),
    );

    const administrator =
        normalizeOptionalId(administratorId);

    const client =
        normalizeOptionalId(clientId);

    if (
        administrator !== null &&
        client !== null
    ) {
        throw new TypeError(
            'Security event cannot have two actor identities.',
        );
    }

    const publicId = randomUUID();

    const result = await executeMutation(`
        INSERT INTO security_events (
            public_id,
            administrator_id,
            client_id,
            event_type,
            severity,
            ip_address,
            request_id,
            metadata_json
        ) VALUES (
            ?, ?, ?, ?, ?,
            INET6_ATON(?), ?, ?
        )
    `, [
        publicId,
        administrator,
        client,
        type,
        severity,
        normalizeIpAddress(ipAddress),
        normalizeAuditRequestId(requestId),
        serializeMetadata(metadata),
    ], executor);

    if (result.affectedRows !== 1) {
        throw new Error(
            'Security event insertion was not confirmed.',
        );
    }

    return {
        ...result,
        publicId,
    };
}

/**
 * Administrator management listing.
 * Authorization must be enforced by the service layer.
 */
export async function listSecurityEvents({
    filters = {},
    limit = 25,
    offset = 0,
} = {}, executor) {
    const pagination = normalizePagination({
        limit,
        offset,
    });

    const where = buildWhere(filters);

    return queryRows(`
        SELECT ${LIST_COLUMNS}
        FROM security_events e
        ${ACTOR_JOINS}
        ${where.sql}
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ? OFFSET ?
    `, [
        ...where.parameters,
        pagination.limit,
        pagination.offset,
    ], executor);
}

export async function countSecurityEvents(
    filters = {},
    executor,
) {
    const where = buildWhere(filters);

    const row = await queryOne(`
        SELECT COUNT(*) AS total
        FROM security_events e
        ${where.sql}
    `, where.parameters, executor);

    return normalizeCount(row?.total);
}

/**
 * Administrator-only detail lookup.
 * Sensitive fields require service-level sanitization.
 */
export async function findSecurityEventByPublicId(
    publicId,
    executor,
) {
    return queryOne(`
        SELECT ${DETAIL_COLUMNS}
        FROM security_events e
        ${ACTOR_JOINS}
        WHERE e.public_id = ?
        LIMIT 1
    `, [
        normalizePublicId(publicId),
    ], executor);
}

/**
 * Lock the event before performing a resolution mutation.
 */
export async function lockSecurityEventByPublicId(
    publicId,
    connection,
) {
    requireTransactionConnection(connection);

    return queryOne(`
        SELECT
            id,
            public_id,
            administrator_id,
            client_id,
            event_type,
            severity,
            resolved_at,
            created_at,
            updated_at
        FROM security_events
        WHERE public_id = ?
        FOR UPDATE
    `, [
        normalizePublicId(publicId),
    ], connection);
}

/**
 * Resolve an event exactly once.
 *
 * The caller must use an active transaction, enforce
 * administrator authorization and write the resolution
 * audit record using the same transaction.
 */
export async function resolveSecurityEvent(
    publicId,
    connection,
) {
    requireTransactionConnection(connection);

    const event = await lockSecurityEventByPublicId(
        publicId,
        connection,
    );

    if (!event) {
        return {
            affectedRows: 0,
            reason: 'NOT_FOUND',
        };
    }

    assertSecurityEventResolvable(event);

    const result = await executeMutation(`
        UPDATE security_events
        SET resolved_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND resolved_at IS NULL
    `, [
        assertAuditDatabaseId(event.id),
    ], connection);

    if (result.affectedRows !== 1) {
        throw new Error(
            'Security event resolution was not confirmed.',
        );
    }

    return {
        ...result,
        publicId: event.public_id,
    };
}

/**
 * Bounded administrator security statistics.
 */
export async function getSecurityEventStatistics({
    from,
    to,
}, executor) {
    const start = normalizeDate(from);
    const end = normalizeDate(to);

    if (!start || !end || start >= end) {
        throw new RangeError(
            'A valid statistics date range is required.',
        );
    }

    if (
        end.getTime() - start.getTime() >
        90 * 86400000
    ) {
        throw new RangeError(
            'Statistics period cannot exceed 90 days.',
        );
    }

    const rows = await queryRows(`
        SELECT
            event_type,
            severity,
            CASE
                WHEN resolved_at IS NULL THEN 0
                ELSE 1
            END AS is_resolved,
            COUNT(*) AS total
        FROM security_events
        WHERE created_at >= ?
          AND created_at < ?
        GROUP BY
            event_type,
            severity,
            is_resolved
    `, [
        databaseDate(start),
        databaseDate(end),
    ], executor);

    const byEventType = Object.create(null);
    const bySeverity = Object.create(null);

    let total = 0;
    let resolved = 0;
    let unresolved = 0;

    for (const row of rows) {
        const count = normalizeCount(row.total);

        const eventType =
            assertSecurityEventType(row.event_type);

        const severity =
            assertAuditSeverity(row.severity);

        const resolution = Number(row.is_resolved);

        if (resolution !== 0 && resolution !== 1) {
            throw new TypeError(
                'Invalid security event resolution state.',
            );
        }

        total = normalizeCount(total + count);

        byEventType[eventType] =
            (byEventType[eventType] ?? 0) + count;

        bySeverity[severity] =
            (bySeverity[severity] ?? 0) + count;

        if (resolution === 1) {
            resolved += count;
        } else {
            unresolved += count;
        }
    }

    return {
        from: start.toISOString(),
        to: end.toISOString(),
        total,
        resolved,
        unresolved,
        byEventType,
        bySeverity,
    };
}
