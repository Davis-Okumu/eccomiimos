import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    withTransaction,
} from '../../database/transaction.js';

import {
    normalizePagination,
    createPaginatedResult,
} from '../../utils/pagination.utils.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    authorizeAuditAdministrator,
    authorizeAuditCustomer,
    assertExactAuditPermission,
} from './audit-authorization.service.js';

import {
    listManagedAuditLogs,
    countManagedAuditLogs,
    findManagedAuditLog,
    listClientAuditLogs,
    countClientAuditLogs,
    findClientAuditLog,
    getAuditStatistics,
} from './audit.repository.js';

import {
    sanitizeAuditMetadata,
    sanitizeAuditSnapshot,
} from './audit.sanitizer.js';

const ADMIN_FILTERS = Object.freeze([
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

const CUSTOMER_FILTERS = Object.freeze([
    'action',
    'resourceType',
    'outcome',
    'from',
    'to',
]);

const MAXIMUM_OFFSET = 1000000;
const MAXIMUM_PAGE_SIZE = 100;

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reject inherited properties, accessors and
 * unexpected query fields.
 */
function copyAllowedFields(value, allowedFields) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new BadRequestError(
            'Invalid audit query.',
        );
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new BadRequestError(
            'Invalid audit query object.',
        );
    }

    const result = Object.create(null);

    for (const key of Reflect.ownKeys(value)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw new BadRequestError(
                'Unsupported audit query field.',
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(value, key);

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new BadRequestError(
                'Invalid audit query field.',
            );
        }

        result[key] = descriptor.value;
    }

    return result;
}

function normalizePublicId(publicId) {
    if (
        typeof publicId !== 'string' ||
        !UUID_PATTERN.test(publicId)
    ) {
        throw new BadRequestError(
            'Invalid audit identifier.',
        );
    }

    return publicId.toLowerCase();
}

function normalizeListQuery(query, allowedFilters) {
    const fields = copyAllowedFields(
        query,
        ['page', 'limit', ...allowedFilters],
    );

    let pagination;

    try {
        pagination = normalizePagination({
            page: fields.page,
            limit: fields.limit,
        });
    } catch {
        throw new BadRequestError(
            'Invalid audit pagination.',
        );
    }

    if (
        pagination.limit > MAXIMUM_PAGE_SIZE ||
        pagination.offset > MAXIMUM_OFFSET
    ) {
        throw new BadRequestError(
            'Audit pagination exceeds permitted limits.',
        );
    }

    const filters = Object.create(null);

    for (const key of allowedFilters) {
        if (
            Object.hasOwn(fields, key) &&
            fields[key] !== undefined &&
            fields[key] !== null
        ) {
            filters[key] = fields[key];
        }
    }

    return {
        pagination,
        filters,
    };
}

/**
 * Translate repository input validation errors.
 *
 * Database errors and unexpected failures retain
 * their original error-handling behavior.
 */
async function executeAuditQuery(operation) {
    try {
        return await operation();
    } catch (error) {
        if (
            error instanceof TypeError ||
            error instanceof RangeError
        ) {
            throw new BadRequestError(
                'Invalid audit query parameters.',
            );
        }

        throw error;
    }
}

/**
 * Historical JSON values are treated as untrusted.
 * Invalid or unsupported payloads are omitted.
 */
function readSafeJson(value, sanitizer) {
    if (value === null || value === undefined) {
        return null;
    }

    try {
        const parsed =
            typeof value === 'string'
                ? JSON.parse(value)
                : value;

        return sanitizer(parsed);
    } catch {
        return null;
    }
}

function serializeAdministratorAuditLog(row) {
    return {
        publicId: row.public_id,
        actorType: row.actor_type,
        administratorPublicId:
            row.administrator_public_id ?? null,
        customerPublicId:
            row.client_public_id ?? null,
        action: row.action,
        resourceType: row.resource_type,
        resourceId: row.resource_id ?? null,
        outcome: row.outcome,
        severity: row.severity,
        requestId: row.request_id ?? null,
        createdAt: row.created_at,
    };
}

function serializeAdministratorAuditDetail(row) {
    return {
        ...serializeAdministratorAuditLog(row),

        ipAddress: row.ip_address ?? null,

        before: readSafeJson(
            row.before_json,
            sanitizeAuditSnapshot,
        ),

        after: readSafeJson(
            row.after_json,
            sanitizeAuditSnapshot,
        ),

        metadata: readSafeJson(
            row.metadata_json,
            sanitizeAuditMetadata,
        ),
    };
}

/**
 * Explicit customer response allowlist.
 *
 * Never return complete database rows.
 * Never expose administrator identity, IP addresses,
 * resource identifiers or internal audit payloads.
 */
function serializeCustomerAuditLog(row) {
    return {
        publicId: row.public_id,
        action: row.action,
        resourceType: row.resource_type,
        outcome: row.outcome,
        createdAt: row.created_at,
    };
}

async function authorizeCustomerActivity(
    auth,
    executor,
) {
    const actor = authorizeAuditCustomer(auth);

    const permissions =
        await listEffectivePermissions(
            actor.actorType,
            actor.actorId,
            executor,
        );

    assertExactAuditPermission(
        permissions,
        {
            resource: 'clients',
            action: 'read',
            accessScope: 'own',
        },
    );

    return actor;
}

/**
 * Administrator: paginated internal audit history.
 */
export async function getAdministratorAuditLogs({
    auth,
    query = {},
}) {
    return withTransaction(async (connection) => {
        await authorizeAuditAdministrator(
            auth,
            'read',
            connection,
        );

        const {
            pagination,
            filters,
        } = normalizeListQuery(
            query,
            ADMIN_FILTERS,
        );

        const rows = await executeAuditQuery(
            () => listManagedAuditLogs({
                filters,
                limit: pagination.limit,
                offset: pagination.offset,
            }, connection),
        );

        const total = await executeAuditQuery(
            () => countManagedAuditLogs(
                filters,
                connection,
            ),
        );

        return createPaginatedResult(
            rows.map(serializeAdministratorAuditLog),
            total,
            pagination,
        );
    });
}

/**
 * Administrator: sanitized individual audit record.
 */
export async function getAdministratorAuditLog({
    auth,
    publicId,
}) {
    return withTransaction(async (connection) => {
        await authorizeAuditAdministrator(
            auth,
            'read',
            connection,
        );

        const identity = normalizePublicId(publicId);

        const row = await findManagedAuditLog(
            identity,
            connection,
        );

        if (!row) {
            throw new NotFoundError();
        }

        return serializeAdministratorAuditDetail(row);
    });
}

/**
 * Administrator: bounded aggregate audit statistics.
 */
export async function getAdministratorAuditStatistics({
    auth,
    query = {},
}) {
    return withTransaction(async (connection) => {
        await authorizeAuditAdministrator(
            auth,
            'read',
            connection,
        );

        const fields = copyAllowedFields(
            query,
            ['from', 'to'],
        );

        return executeAuditQuery(
            () => getAuditStatistics({
                from: fields.from,
                to: fields.to,
            }, connection),
        );
    });
}

/**
 * Customer: paginated personal activity history.
 *
 * Customer identity is always derived from the
 * authenticated server context.
 */
export async function getCustomerAuditLogs({
    auth,
    query = {},
}) {
    return withTransaction(async (connection) => {
        const actor = await authorizeCustomerActivity(
            auth,
            connection,
        );

        const {
            pagination,
            filters,
        } = normalizeListQuery(
            query,
            CUSTOMER_FILTERS,
        );

        const rows = await executeAuditQuery(
            () => listClientAuditLogs({
                clientId: actor.actorId,
                filters,
                limit: pagination.limit,
                offset: pagination.offset,
            }, connection),
        );

        const total = await executeAuditQuery(
            () => countClientAuditLogs({
                clientId: actor.actorId,
                filters,
            }, connection),
        );

        return createPaginatedResult(
            rows.map(serializeCustomerAuditLog),
            total,
            pagination,
        );
    });
}

/**
 * Customer: individual owned activity record.
 *
 * Missing records and records belonging to another
 * customer receive the same not-found response.
 */
export async function getCustomerAuditLog({
    auth,
    publicId,
}) {
    return withTransaction(async (connection) => {
        const actor = await authorizeCustomerActivity(
            auth,
            connection,
        );

        const identity = normalizePublicId(publicId);

        const row = await findClientAuditLog({
            clientId: actor.actorId,
            publicId: identity,
        }, connection);

        if (!row) {
            throw new NotFoundError();
        }

        return serializeCustomerAuditLog(row);
    });
}