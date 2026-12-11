import { randomUUID } from 'node:crypto';

import {
    executeMutation,
    queryRows,
} from '../../database/index.js';

export function insertAuditLog(event, executor) {
    return executeMutation(
        `INSERT INTO audit_logs (
            public_id, administrator_id, client_id,
            actor_type, action, resource_type,
            resource_id, outcome, severity,
            request_id, ip_address, metadata_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                   INET6_ATON(?), ?)`,
        [
            randomUUID(),
            event.administratorId,
            event.clientId,
            event.actorType,
            event.action,
            event.resourceType,
            event.resourceId,
            event.outcome,
            event.severity,
            event.requestId,
            event.ipAddress,
            JSON.stringify(event.metadata),
        ],
        executor,
    );
}

export function listAuditLogs({
    limit = 25,
    offset = 0,
} = {}, executor) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        !Number.isSafeInteger(offset) ||
        offset < 0
    ) {
        throw new TypeError('Invalid audit pagination.');
    }

    return queryRows(
        `SELECT public_id, actor_type, action,
                resource_type, resource_id,
                outcome, severity, request_id, created_at
         FROM audit_logs
         ORDER BY id DESC
         LIMIT ? OFFSET ?`,
        [limit, offset],
        executor,
    );
}


// ============================================================
// Managed audit queries and customer-owned activity history.
// Existing audit-writing functions remain unchanged.
// ============================================================

import {
    queryOne as managedAuditQueryOne,
} from '../../database/query.js';

import {
    AUDIT_POLICY,
    assertAuditDatabaseId,
    assertAuditAction,
    assertAuditActorType,
    assertAuditSeverity,
    assertAuditOutcome,
    assertAuditResourceType,
    normalizeAuditResourceId,
    normalizeAuditRequestId,
} from './audit.policy.js';

const MANAGED_AUDIT_UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MANAGED_AUDIT_FILTERS = Object.freeze([
    'actorType',
    'administratorId',
    'clientId',
    'action',
    'resourceType',
    'resourceId',
    'outcome',
    'severity',
    'requestId',
    'from',
    'to',
]);

const CLIENT_AUDIT_FILTERS = Object.freeze([
    'action',
    'resourceType',
    'outcome',
    'from',
    'to',
]);

const MANAGED_AUDIT_LIST_COLUMNS = `
    a.public_id,
    a.actor_type,
    a.action,
    a.resource_type,
    a.resource_id,
    a.outcome,
    a.severity,
    a.request_id,
    administrator.public_id AS administrator_public_id,
    client.public_id AS client_public_id,
    a.created_at
`;

const MANAGED_AUDIT_DETAIL_COLUMNS = `
    ${MANAGED_AUDIT_LIST_COLUMNS},
    INET6_NTOA(a.ip_address) AS ip_address,
    a.before_json,
    a.after_json,
    a.metadata_json
`;

const MANAGED_AUDIT_ACTOR_JOINS = `
    LEFT JOIN administrators administrator
        ON administrator.id = a.administrator_id
    LEFT JOIN clients client
        ON client.id = a.client_id
`;

const CLIENT_AUDIT_COLUMNS = `
    a.public_id,
    a.action,
    a.resource_type,
    a.outcome,
    a.created_at
`;

function normalizeManagedAuditPublicId(value) {
    if (
        typeof value !== 'string' ||
        !MANAGED_AUDIT_UUID_PATTERN.test(value)
    ) {
        throw new TypeError('Invalid audit public identity.');
    }

    return value.toLowerCase();
}

function normalizeManagedAuditDate(value) {
    if (value === null || value === undefined) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
            .test(value)
    ) {
        throw new TypeError('Invalid UTC audit date.');
    }

    const parsed = new Date(value);

    if (!Number.isFinite(parsed.getTime())) {
        throw new TypeError('Invalid UTC audit date.');
    }

    const expected = value.replace(
        /(?:\.(\d{1,3}))?Z$/,
        (_, fraction) =>
            `.${(fraction ?? '').padEnd(3, '0')}Z`,
    );

    if (
        parsed.toISOString() !== expected ||
        parsed.getUTCFullYear() < 1000 ||
        parsed.getUTCFullYear() > 9999
    ) {
        throw new RangeError('Invalid audit calendar date.');
    }

    return parsed;
}

function toManagedAuditDatabaseDate(value) {
    return value
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
}

function normalizeManagedAuditPagination({
    limit = 25,
    offset = 0,
} = {}) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > AUDIT_POLICY.maximumPageSize
    ) {
        throw new RangeError('Invalid audit page size.');
    }

    if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 1000000
    ) {
        throw new RangeError('Invalid audit offset.');
    }

    return { limit, offset };
}

function assertManagedAuditFilterFields(
    filters,
    allowedFields,
) {
    if (
        !filters ||
        typeof filters !== 'object' ||
        Array.isArray(filters)
    ) {
        throw new TypeError('Invalid audit filters.');
    }

    const prototype = Object.getPrototypeOf(filters);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError('Invalid audit filter prototype.');
    }

    for (const field of Object.keys(filters)) {
        if (!allowedFields.includes(field)) {
            throw new TypeError('Unsupported audit filter.');
        }
    }
}

function buildManagedAuditWhere(
    filters = {},
    { ownerId = null } = {},
) {
    assertManagedAuditFilterFields(
        filters,
        ownerId === null
            ? MANAGED_AUDIT_FILTERS
            : CLIENT_AUDIT_FILTERS,
    );

    const conditions = [];
    const parameters = [];

    function add(condition, value) {
        conditions.push(condition);
        parameters.push(value);
    }

    if (ownerId !== null) {
        add(
            'a.client_id = ?',
            assertAuditDatabaseId(ownerId),
        );

        add('a.actor_type = ?', 'client');
    }

    if (filters.actorType != null) {
        add(
            'a.actor_type = ?',
            assertAuditActorType(filters.actorType),
        );
    }

    if (filters.administratorId != null) {
        add(
            'a.administrator_id = ?',
            assertAuditDatabaseId(
                filters.administratorId,
            ),
        );
    }

    if (filters.clientId != null) {
        add(
            'a.client_id = ?',
            assertAuditDatabaseId(filters.clientId),
        );
    }

    if (filters.action != null) {
        add(
            'a.action = ?',
            assertAuditAction(filters.action),
        );
    }

    if (filters.resourceType != null) {
        add(
            'a.resource_type = ?',
            assertAuditResourceType(
                filters.resourceType,
            ),
        );
    }

    if (filters.resourceId != null) {
        add(
            'a.resource_id = ?',
            normalizeAuditResourceId(
                filters.resourceId,
            ),
        );
    }

    if (filters.outcome != null) {
        add(
            'a.outcome = ?',
            assertAuditOutcome(filters.outcome),
        );
    }

    if (filters.severity != null) {
        add(
            'a.severity = ?',
            assertAuditSeverity(filters.severity),
        );
    }

    if (filters.requestId != null) {
        add(
            'a.request_id = ?',
            normalizeAuditRequestId(
                filters.requestId,
            ),
        );
    }

    const from = normalizeManagedAuditDate(
        filters.from,
    );

    const to = normalizeManagedAuditDate(
        filters.to,
    );

    if (from && to && from >= to) {
        throw new RangeError('Invalid audit date range.');
    }

    if (from) {
        add(
            'a.created_at >= ?',
            toManagedAuditDatabaseDate(from),
        );
    }

    if (to) {
        add(
            'a.created_at < ?',
            toManagedAuditDatabaseDate(to),
        );
    }

    return {
        sql: conditions.length
            ? `WHERE ${conditions.join(' AND ')}`
            : '',
        parameters,
    };
}

function normalizeManagedAuditCount(value) {
    if (
        typeof value !== 'number' &&
        typeof value !== 'string' &&
        typeof value !== 'bigint'
    ) {
        throw new TypeError('Invalid audit count.');
    }

    if (
        typeof value === 'string' &&
        !/^\d+$/.test(value)
    ) {
        throw new TypeError('Invalid audit count.');
    }

    const total = Number(value);

    if (
        !Number.isSafeInteger(total) ||
        total < 0
    ) {
        throw new RangeError('Invalid audit count.');
    }

    return total;
}

/**
 * Administrator audit listing.
 * Service-level authorization is mandatory.
 */
export async function listManagedAuditLogs({
    filters = {},
    limit = 25,
    offset = 0,
} = {}, executor) {
    const pagination =
        normalizeManagedAuditPagination({
            limit,
            offset,
        });

    const where = buildManagedAuditWhere(filters);

    return queryRows(`
        SELECT ${MANAGED_AUDIT_LIST_COLUMNS}
        FROM audit_logs a
        ${MANAGED_AUDIT_ACTOR_JOINS}
        ${where.sql}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT ? OFFSET ?
    `, [
        ...where.parameters,
        pagination.limit,
        pagination.offset,
    ], executor);
}

export async function countManagedAuditLogs(
    filters = {},
    executor,
) {
    const where = buildManagedAuditWhere(filters);

    const row = await managedAuditQueryOne(`
        SELECT COUNT(*) AS total
        FROM audit_logs a
        ${where.sql}
    `, where.parameters, executor);

    return normalizeManagedAuditCount(row?.total);
}

/**
 * Administrator audit details.
 * Stored JSON requires sanitization before exposure.
 */
export async function findManagedAuditLog(
    publicId,
    executor,
) {
    const identity =
        normalizeManagedAuditPublicId(publicId);

    return managedAuditQueryOne(`
        SELECT ${MANAGED_AUDIT_DETAIL_COLUMNS}
        FROM audit_logs a
        ${MANAGED_AUDIT_ACTOR_JOINS}
        WHERE a.public_id = ?
        LIMIT 1
    `, [identity], executor);
}

/**
 * Customer-owned activity.
 * clientId must originate from authenticated server context.
 */
export async function listClientAuditLogs({
    clientId,
    filters = {},
    limit = 25,
    offset = 0,
}, executor) {
    const ownerId = assertAuditDatabaseId(clientId);

    const pagination =
        normalizeManagedAuditPagination({
            limit,
            offset,
        });

    const where = buildManagedAuditWhere(
        filters,
        { ownerId },
    );

    return queryRows(`
        SELECT ${CLIENT_AUDIT_COLUMNS}
        FROM audit_logs a
        ${where.sql}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT ? OFFSET ?
    `, [
        ...where.parameters,
        pagination.limit,
        pagination.offset,
    ], executor);
}

export async function countClientAuditLogs({
    clientId,
    filters = {},
}, executor) {
    const ownerId = assertAuditDatabaseId(clientId);

    const where = buildManagedAuditWhere(
        filters,
        { ownerId },
    );

    const row = await managedAuditQueryOne(`
        SELECT COUNT(*) AS total
        FROM audit_logs a
        ${where.sql}
    `, where.parameters, executor);

    return normalizeManagedAuditCount(row?.total);
}

export async function findClientAuditLog({
    clientId,
    publicId,
}, executor) {
    const ownerId = assertAuditDatabaseId(clientId);

    const identity =
        normalizeManagedAuditPublicId(publicId);

    return managedAuditQueryOne(`
        SELECT ${CLIENT_AUDIT_COLUMNS}
        FROM audit_logs a
        WHERE a.public_id = ?
          AND a.client_id = ?
          AND a.actor_type = 'client'
        LIMIT 1
    `, [
        identity,
        ownerId,
    ], executor);
}

/**
 * Bounded administrator audit statistics.
 * Aggregated results contain no sensitive payloads.
 */
export async function getAuditStatistics({
    from,
    to,
}, executor) {
    const start = normalizeManagedAuditDate(from);
    const end = normalizeManagedAuditDate(to);

    if (!start || !end || start >= end) {
        throw new RangeError(
            'Audit statistics require a valid date range.',
        );
    }

    const maximumDuration =
        AUDIT_POLICY.maximumStatisticsDays *
        86400000;

    if (
        end.getTime() - start.getTime() >
        maximumDuration
    ) {
        throw new RangeError(
            'Audit statistics date range exceeds policy.',
        );
    }

    const rows = await queryRows(`
        SELECT
            a.actor_type,
            a.outcome,
            a.severity,
            COUNT(*) AS total
        FROM audit_logs a
        WHERE a.created_at >= ?
          AND a.created_at < ?
        GROUP BY
            a.actor_type,
            a.outcome,
            a.severity
        ORDER BY
            a.actor_type,
            a.outcome,
            a.severity
    `, [
        toManagedAuditDatabaseDate(start),
        toManagedAuditDatabaseDate(end),
    ], executor);

    const byActorType = Object.create(null);
    const byOutcome = Object.create(null);
    const bySeverity = Object.create(null);

    let total = 0;

    for (const row of rows) {
        const count =
            normalizeManagedAuditCount(row.total);

        const actorType =
            assertAuditActorType(row.actor_type);

        const outcome =
            assertAuditOutcome(row.outcome);

        const severity =
            assertAuditSeverity(row.severity);

        total = normalizeManagedAuditCount(
            total + count,
        );

        byActorType[actorType] =
            (byActorType[actorType] ?? 0) + count;

        byOutcome[outcome] =
            (byOutcome[outcome] ?? 0) + count;

        bySeverity[severity] =
            (bySeverity[severity] ?? 0) + count;
    }

    return {
        from: start.toISOString(),
        to: end.toISOString(),
        total,
        byActorType,
        byOutcome,
        bySeverity,
    };
}
