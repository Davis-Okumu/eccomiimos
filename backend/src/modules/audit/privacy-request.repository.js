import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    assertAuditDatabaseId,
} from './audit.policy.js';

import {
    PRIVACY_REQUEST_POLICY,
    PRIVACY_REQUEST_STATUS,
    assertPrivacyRequestType,
    assertPrivacyRequestStatus,
    assertPrivacyRequestTransition,
    assertPrivacyRequestVerified,
    isTerminalPrivacyRequest,
    normalizePrivacyRequestDescription,
} from './privacy-request.policy.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CLIENT_COLUMNS = `
    r.public_id,
    r.request_type,
    r.status,
    r.verified_at,
    r.due_at,
    r.completed_at,
    r.created_at,
    r.updated_at
`;

const ADMIN_COLUMNS = `
    ${CLIENT_COLUMNS},
    client.public_id AS client_public_id,
    administrator.public_id AS assigned_admin_public_id
`;

const ADMIN_JOINS = `
    LEFT JOIN clients client
        ON client.id = r.client_id
    LEFT JOIN administrators administrator
        ON administrator.id = r.assigned_admin_id
`;

const LOCK_COLUMNS = `
    id,
    public_id,
    client_id,
    assigned_admin_id,
    request_type,
    status,
    verified_at,
    due_at,
    completed_at,
    created_at,
    updated_at
`;

const ADMIN_FILTER_FIELDS = Object.freeze([
    'requestType',
    'status',
    'clientId',
    'assignedAdminId',
    'unassigned',
    'overdue',
    'from',
    'to',
]);

const CLIENT_FILTER_FIELDS = Object.freeze([
    'requestType',
    'status',
    'from',
    'to',
]);

function normalizePublicId(value) {
    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid privacy request public identity.',
        );
    }

    return value.toLowerCase();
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
        throw new TypeError(
            'Invalid privacy request date.',
        );
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw new TypeError(
            'Invalid privacy request date.',
        );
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
            'Invalid privacy request calendar date.',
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

function normalizeDueDate(value) {
    const date = normalizeDate(value);

    if (!date) {
        return null;
    }

    if (date.getTime() <= Date.now()) {
        throw new RangeError(
            'Privacy request deadline must be in the future.',
        );
    }

    return databaseDate(date);
}

function normalizePagination({
    limit = 25,
    offset = 0,
} = {}) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > PRIVACY_REQUEST_POLICY.maximumPageSize ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 1000000
    ) {
        throw new RangeError(
            'Invalid privacy request pagination.',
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
            'Invalid privacy request count.',
        );
    }

    if (
        typeof value === 'string' &&
        !/^\d+$/.test(value)
    ) {
        throw new TypeError(
            'Invalid privacy request count.',
        );
    }

    const count = Number(value);

    if (
        !Number.isSafeInteger(count) ||
        count < 0
    ) {
        throw new RangeError(
            'Invalid privacy request count.',
        );
    }

    return count;
}

function requireTransactionConnection(connection) {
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

    return connection;
}

function assertMutationConfirmed(result) {
    if (result.affectedRows !== 1) {
        throw new Error(
            'Privacy request mutation was not confirmed.',
        );
    }

    return result;
}

function assertMutableRequest(request) {
    if (!request) {
        throw new Error(
            'Privacy request not found.',
        );
    }

    if (isTerminalPrivacyRequest(request.status)) {
        throw new Error(
            'Terminal privacy request cannot be modified.',
        );
    }

    return request;
}

function buildWhere(
    filters = {},
    {
        clientId = null,
        clientScope = false,
    } = {},
) {
    if (
        !filters ||
        typeof filters !== 'object' ||
        Array.isArray(filters)
    ) {
        throw new TypeError(
            'Invalid privacy request filters.',
        );
    }

    const prototype = Object.getPrototypeOf(filters);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid privacy request filter prototype.',
        );
    }

    const allowedFields = clientScope
        ? CLIENT_FILTER_FIELDS
        : ADMIN_FILTER_FIELDS;

    for (const field of Object.keys(filters)) {
        if (!allowedFields.includes(field)) {
            throw new TypeError(
                'Unsupported privacy request filter.',
            );
        }
    }

    const conditions = [];
    const parameters = [];

    function add(condition, value) {
        conditions.push(condition);
        parameters.push(value);
    }

    if (clientScope) {
        add(
            'r.client_id = ?',
            assertAuditDatabaseId(clientId),
        );
    }

    if (filters.requestType != null) {
        add(
            'r.request_type = ?',
            assertPrivacyRequestType(
                filters.requestType,
            ),
        );
    }

    if (filters.status != null) {
        add(
            'r.status = ?',
            assertPrivacyRequestStatus(
                filters.status,
            ),
        );
    }

    if (!clientScope) {
        if (filters.clientId != null) {
            add(
                'r.client_id = ?',
                assertAuditDatabaseId(
                    filters.clientId,
                ),
            );
        }

        if (filters.assignedAdminId != null) {
            add(
                'r.assigned_admin_id = ?',
                assertAuditDatabaseId(
                    filters.assignedAdminId,
                ),
            );
        }

        if (filters.unassigned !== undefined) {
            if (
                typeof filters.unassigned !== 'boolean'
            ) {
                throw new TypeError(
                    'Invalid assignment filter.',
                );
            }

            if (
                filters.unassigned &&
                filters.assignedAdminId != null
            ) {
                throw new TypeError(
                    'Conflicting assignment filters.',
                );
            }

            conditions.push(
                filters.unassigned
                    ? 'r.assigned_admin_id IS NULL'
                    : 'r.assigned_admin_id IS NOT NULL',
            );
        }

        if (filters.overdue !== undefined) {
            if (
                typeof filters.overdue !== 'boolean'
            ) {
                throw new TypeError(
                    'Invalid overdue filter.',
                );
            }

            const overdueCondition = `
                r.due_at IS NOT NULL
                AND r.due_at < UTC_TIMESTAMP(6)
                AND r.status NOT IN (
                    'completed',
                    'rejected',
                    'cancelled'
                )
            `;

            conditions.push(
                filters.overdue
                    ? `(${overdueCondition})`
                    : `NOT (${overdueCondition})`,
            );
        }
    }

    const from = normalizeDate(filters.from);
    const to = normalizeDate(filters.to);

    if (from && to && from >= to) {
        throw new RangeError(
            'Invalid privacy request date range.',
        );
    }

    if (from) {
        add(
            'r.created_at >= ?',
            databaseDate(from),
        );
    }

    if (to) {
        add(
            'r.created_at < ?',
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

/**
 * Create a customer-owned privacy request.
 *
 * The client identity must originate from authenticated
 * server context, never an arbitrary request body.
 *
 * Lifecycle auditing must use the same transaction.
 */
export async function insertPrivacyRequest({
    clientId,
    requestType,
    description = null,
    dueAt = null,
}, connection) {
    requireTransactionConnection(connection);

    const ownerId = assertAuditDatabaseId(clientId);

    const type = assertPrivacyRequestType(
        requestType,
    );

    const normalizedDescription =
        normalizePrivacyRequestDescription(
            description,
        );

    const publicId = randomUUID();

    const result = await executeMutation(`
        INSERT INTO data_subject_requests (
            public_id,
            client_id,
            request_type,
            description,
            status,
            due_at
        ) VALUES (
            ?, ?, ?, ?, ?, ?
        )
    `, [
        publicId,
        ownerId,
        type,
        normalizedDescription,
        PRIVACY_REQUEST_STATUS.PENDING,
        normalizeDueDate(dueAt),
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId,
    };
}

/**
 * Administrator management listing.
 *
 * The service must enforce administrator permissions.
 * Free-text descriptions are excluded from list results.
 */
export async function listPrivacyRequests({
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
        SELECT ${ADMIN_COLUMNS}
        FROM data_subject_requests r
        ${ADMIN_JOINS}
        ${where.sql}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ? OFFSET ?
    `, [
        ...where.parameters,
        pagination.limit,
        pagination.offset,
    ], executor);
}

export async function countPrivacyRequests(
    filters = {},
    executor,
) {
    const where = buildWhere(filters);

    const row = await queryOne(`
        SELECT COUNT(*) AS total
        FROM data_subject_requests r
        ${where.sql}
    `, where.parameters, executor);

    return normalizeCount(row?.total);
}

/**
 * Administrator detail lookup.
 *
 * Description is sensitive and must never be copied
 * into ordinary audit metadata or application logs.
 */
export async function findPrivacyRequestByPublicId(
    publicId,
    executor,
) {
    return queryOne(`
        SELECT
            ${ADMIN_COLUMNS},
            r.description
        FROM data_subject_requests r
        ${ADMIN_JOINS}
        WHERE r.public_id = ?
        LIMIT 1
    `, [
        normalizePublicId(publicId),
    ], executor);
}

/**
 * Customer listing with mandatory SQL ownership.
 *
 * Customer filters cannot override the owner identity.
 */
export async function listClientPrivacyRequests(
    clientId,
    {
        filters = {},
        limit = 25,
        offset = 0,
    } = {},
    executor,
) {
    const pagination = normalizePagination({
        limit,
        offset,
    });

    const where = buildWhere(filters, {
        clientId,
        clientScope: true,
    });

    return queryRows(`
        SELECT ${CLIENT_COLUMNS}
        FROM data_subject_requests r
        ${where.sql}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ? OFFSET ?
    `, [
        ...where.parameters,
        pagination.limit,
        pagination.offset,
    ], executor);
}

export async function countClientPrivacyRequests(
    clientId,
    filters = {},
    executor,
) {
    const where = buildWhere(filters, {
        clientId,
        clientScope: true,
    });

    const row = await queryOne(`
        SELECT COUNT(*) AS total
        FROM data_subject_requests r
        ${where.sql}
    `, where.parameters, executor);

    return normalizeCount(row?.total);
}

export async function findClientPrivacyRequestByPublicId(
    clientId,
    publicId,
    executor,
) {
    return queryOne(`
        SELECT
            ${CLIENT_COLUMNS},
            r.description
        FROM data_subject_requests r
        WHERE r.client_id = ?
          AND r.public_id = ?
        LIMIT 1
    `, [
        assertAuditDatabaseId(clientId),
        normalizePublicId(publicId),
    ], executor);
}

/**
 * Administrator mutation lock.
 */
export async function lockPrivacyRequestByPublicId(
    publicId,
    connection,
) {
    requireTransactionConnection(connection);

    return queryOne(`
        SELECT ${LOCK_COLUMNS}
        FROM data_subject_requests
        WHERE public_id = ?
        FOR UPDATE
    `, [
        normalizePublicId(publicId),
    ], connection);
}

/**
 * Customer mutation lock with mandatory ownership.
 */
export async function lockClientPrivacyRequestByPublicId(
    clientId,
    publicId,
    connection,
) {
    requireTransactionConnection(connection);

    return queryOne(`
        SELECT ${LOCK_COLUMNS}
        FROM data_subject_requests
        WHERE client_id = ?
          AND public_id = ?
        FOR UPDATE
    `, [
        assertAuditDatabaseId(clientId),
        normalizePublicId(publicId),
    ], connection);
}

/**
 * Assign or reassign an open privacy request.
 *
 * The service must validate the acting administrator
 * and the selected administrator's eligibility.
 */
export async function assignPrivacyRequest({
    publicId,
    administratorId,
}, connection) {
    requireTransactionConnection(connection);

    const assigneeId =
        assertAuditDatabaseId(administratorId);

    const request = assertMutableRequest(
        await lockPrivacyRequestByPublicId(
            publicId,
            connection,
        ),
    );

    if (
        request.assigned_admin_id != null &&
        String(request.assigned_admin_id) === assigneeId
    ) {
        return {
            affectedRows: 0,
            unchanged: true,
            publicId: request.public_id,
        };
    }

    const result = await executeMutation(`
        UPDATE data_subject_requests
        SET assigned_admin_id = ?
        WHERE id = ?
          AND status = ?
    `, [
        assigneeId,
        assertAuditDatabaseId(request.id),
        request.status,
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId: request.public_id,
    };
}

/**
 * Change the deadline of an open privacy request.
 *
 * Deadline calculation and legal compliance belong
 * to the service and approved business policies.
 */
export async function updatePrivacyRequestDeadline({
    publicId,
    dueAt,
}, connection) {
    requireTransactionConnection(connection);

    const deadline = normalizeDueDate(dueAt);

    if (!deadline) {
        throw new TypeError(
            'A privacy request deadline is required.',
        );
    }

    const request = assertMutableRequest(
        await lockPrivacyRequestByPublicId(
            publicId,
            connection,
        ),
    );

    const result = await executeMutation(`
        UPDATE data_subject_requests
        SET due_at = ?
        WHERE id = ?
          AND status = ?
    `, [
        deadline,
        assertAuditDatabaseId(request.id),
        request.status,
    ], connection);

    return {
        ...result,
        publicId: request.public_id,
    };
}

/**
 * Administrator lifecycle transition.
 *
 * Entering verified status records verified_at.
 * Identity verification evidence must be established
 * by the authorized service before calling this method.
 *
 * Entering a terminal state records completed_at.
 * No personal data is erased by this operation.
 */
export async function transitionPrivacyRequest({
    publicId,
    nextStatus,
}, connection) {
    requireTransactionConnection(connection);

    const request = assertMutableRequest(
        await lockPrivacyRequestByPublicId(
            publicId,
            connection,
        ),
    );

    const status = assertPrivacyRequestTransition(
        request.status,
        nextStatus,
    );

    if (
        status === PRIVACY_REQUEST_STATUS.VERIFIED ||
        status === PRIVACY_REQUEST_STATUS.IN_PROGRESS ||
        status === PRIVACY_REQUEST_STATUS.COMPLETED
    ) {
        if (request.assigned_admin_id == null) {
            throw new Error(
                'Privacy request assignment is required.',
            );
        }
    }

    if (
        status === PRIVACY_REQUEST_STATUS.IN_PROGRESS ||
        status === PRIVACY_REQUEST_STATUS.COMPLETED
    ) {
        assertPrivacyRequestVerified(request);
    }

    if (
        status === PRIVACY_REQUEST_STATUS.VERIFIED &&
        request.client_id == null
    ) {
        throw new Error(
            'Privacy request has no associated client.',
        );
    }

    const terminal = isTerminalPrivacyRequest(
        status,
    );

    const result = await executeMutation(`
        UPDATE data_subject_requests
        SET
            status = ?,
            verified_at = CASE
                WHEN ? = 'verified'
                    THEN UTC_TIMESTAMP(6)
                ELSE verified_at
            END,
            completed_at = CASE
                WHEN ? = 1
                    THEN UTC_TIMESTAMP(6)
                ELSE completed_at
            END
        WHERE id = ?
          AND status = ?
    `, [
        status,
        status,
        terminal ? 1 : 0,
        assertAuditDatabaseId(request.id),
        request.status,
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId: request.public_id,
        previousStatus: request.status,
        status,
    };
}

/**
 * Customer cancellation.
 *
 * The customer cannot select an arbitrary next status.
 * Cancellation is restricted by ownership and the
 * authoritative lifecycle transition policy.
 */
export async function cancelClientPrivacyRequest({
    clientId,
    publicId,
}, connection) {
    requireTransactionConnection(connection);

    const ownerId = assertAuditDatabaseId(clientId);

    const request =
        await lockClientPrivacyRequestByPublicId(
            ownerId,
            publicId,
            connection,
        );

    if (!request) {
        return {
            affectedRows: 0,
            reason: 'NOT_FOUND',
        };
    }

    assertMutableRequest(request);

    const status = assertPrivacyRequestTransition(
        request.status,
        PRIVACY_REQUEST_STATUS.CANCELLED,
    );

    const result = await executeMutation(`
        UPDATE data_subject_requests
        SET
            status = ?,
            completed_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND client_id = ?
          AND status = ?
    `, [
        status,
        assertAuditDatabaseId(request.id),
        ownerId,
        request.status,
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId: request.public_id,
        previousStatus: request.status,
        status,
    };
}

/**
 * Administrator privacy request statistics.
 *
 * Statistics are limited to a 366-day creation period.
 * Overdue counts describe currently open requests
 * created during that period.
 */
export async function getPrivacyRequestStatistics({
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
        366 * 86400000
    ) {
        throw new RangeError(
            'Statistics period cannot exceed 366 days.',
        );
    }

    const rows = await queryRows(`
        SELECT
            request_type,
            status,
            COUNT(*) AS total,
            SUM(
                CASE
                    WHEN due_at IS NOT NULL
                     AND due_at < UTC_TIMESTAMP(6)
                     AND status NOT IN (
                        'completed',
                        'rejected',
                        'cancelled'
                     )
                    THEN 1
                    ELSE 0
                END
            ) AS overdue_total
        FROM data_subject_requests
        WHERE created_at >= ?
          AND created_at < ?
        GROUP BY request_type, status
    `, [
        databaseDate(start),
        databaseDate(end),
    ], executor);

    const byRequestType = Object.create(null);
    const byStatus = Object.create(null);

    let total = 0;
    let open = 0;
    let terminal = 0;
    let overdue = 0;

    for (const row of rows) {
        const type = assertPrivacyRequestType(
            row.request_type,
        );

        const status = assertPrivacyRequestStatus(
            row.status,
        );

        const count = normalizeCount(row.total);

        const overdueCount = normalizeCount(
            row.overdue_total,
        );

        if (overdueCount > count) {
            throw new RangeError(
                'Invalid overdue request count.',
            );
        }

        total = normalizeCount(total + count);
        overdue = normalizeCount(
            overdue + overdueCount,
        );

        byRequestType[type] =
            (byRequestType[type] ?? 0) + count;

        byStatus[status] =
            (byStatus[status] ?? 0) + count;

        if (isTerminalPrivacyRequest(status)) {
            terminal += count;
        } else {
            open += count;
        }
    }

    return {
        from: start.toISOString(),
        to: end.toISOString(),
        total,
        open,
        terminal,
        overdue,
        byRequestType,
        byStatus,
    };
}
