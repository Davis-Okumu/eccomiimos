import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import {
    queryRows,
    queryOne,
    executeMutation,
    withTransaction,
} from '../../database/index.js';

import {
    ValidationError,
    NotFoundError,
} from '../../errors/index.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    requireAdministrator,
    requireClient,
} from '../../middleware/authentication.middleware.js';

import {
    requireFullyAuthenticated,
} from '../auth/session.service.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../utils/response.utils.js';

export {
    z,
    randomUUID,
    queryRows,
    queryOne,
    executeMutation,
    withTransaction,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendPaginated,
};

export const uuid = z.string().uuid();

export const slug = z.string()
    .trim()
    .min(1)
    .max(180)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const text = (max = 255) =>
    z.string().trim().min(1).max(max);

export const optionalText = (max = 10000) =>
    text(max).nullable().optional();

export const percentage = z.number().min(0).max(100);

export const currency = z.string().regex(/^[A-Z]{3}$/);

export const money = z.string().regex(
    /^\d{1,15}(?:\.\d{1,4})?$/
);

export const visibility = z.enum(['private', 'public']);

export const pageSchema = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export function parse(schema, value) {
    const result = schema.safeParse(value);

    if (!result.success) {
        throw new ValidationError(
            result.error.issues.map(issue => ({
                field: issue.path.join('.'),
                code: 'INVALID_VALUE',
            }))
        );
    }

    return result.data;
}

export function invalid(field) {
    throw new ValidationError([
        { field, code: 'INVALID_VALUE' },
    ]);
}

export function required(row) {
    if (!row) {
        throw new NotFoundError();
    }

    return row;
}

export function adminGuard(router) {
    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
    );
}

export function clientGuard(router) {
    router.use(
        requireClient,
        requireFullyAuthenticated,
        requireCsrf,
    );
}

export function publicId(req) {
    return parse(uuid, req.params.publicId);
}

export function reference(prefix) {
    return `${prefix}-${randomUUID().toUpperCase()}`;
}

export async function audit(
    connection,
    auth,
    resourceType,
    resourceId,
    action,
) {
    return recordAuditEvent({
        auth,
        resourceType,
        resourceId,
        action,
        outcome: 'success',
        severity: 'info',
    }, connection);
}

export async function paginate(
    selectSql,
    countSql,
    parameters,
    query,
) {
    const { page, limit } = query;

    const [items, count] = await Promise.all([
        queryRows(
            `${selectSql} LIMIT ? OFFSET ?`,
            [...parameters, limit, (page - 1) * limit],
        ),
        queryOne(countSql, parameters),
    ]);

    const total = Number(count.total);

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

export async function sendList(res, promise) {
    const result = await promise;

    return sendPaginated(
        res,
        result.items,
        result.pagination,
    );
}

export async function resolvePublicMedia(id, connection) {
    return required(await queryOne(
        `SELECT id, public_id AS publicId
         FROM media
         WHERE public_id = ?
           AND storage_provider = 'local'
           AND visibility = 'public'
           AND status = 'active'
           AND uploaded_by_client_id IS NULL
           AND archived_at IS NULL
           AND mime_type IN (
               'image/jpeg', 'image/png', 'image/webp'
           )
         FOR UPDATE`,
        [id],
        connection,
    ));
}
