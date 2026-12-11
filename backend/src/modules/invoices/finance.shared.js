import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import {
    queryRows,
    queryOne,
} from '../../database/index.js';

import {
    ValidationError,
    NotFoundError,
    AuthorizationError,
} from '../../errors/index.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

export const uuid = z.string().uuid();

export const amountSchema = z.string().regex(
    /^(0|[1-9]\d{0,14})(\.\d{1,4})?$/,
);

export const positiveAmountSchema = amountSchema.refine(
    (value) => toScaled(value) > 0n,
);

export const currencySchema = z.string()
    .regex(/^[A-Z]{3}$/)
    .default('KES');

export const dateSchema = z.iso.date();

export const listSchema = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export function parse(schema, value) {
    const result = schema.safeParse(value);

    if (!result.success) {
        throw new ValidationError(
            'Invalid financial request.',
            result.error.issues.map((issue) => ({
                field: issue.path.join('.'),
                code: 'INVALID_VALUE',
            })),
        );
    }

    return result.data;
}

export function invalid(field) {
    throw new ValidationError(
        'Invalid financial operation.',
        [{
            field,
            code: 'INVALID_VALUE',
        }],
    );
}

export function toScaled(value) {
    const [whole, fraction = ''] = String(value).split('.');

    return (
        BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'))
    );
}

export function formatAmount(value) {
    if (
        value < 0n ||
        value > 9999999999999999999n
    ) {
        invalid('amount');
    }

    return (
        `${value / 10000n}.` +
        String(value % 10000n).padStart(4, '0')
    );
}

export function reference(prefix) {
    return `${prefix}-${randomUUID().toUpperCase()}`;
}

export function assertAdmin(auth, resource, action) {
    if (
        auth?.actorType !== 'admin' ||
        !auth.actorId ||
        !auth.permissions?.some((permission) =>
            permission.resource === resource &&
            permission.action === action &&
            permission.accessScope === 'all'
        )
    ) {
        throw new AuthorizationError(
            'Financial operation is not authorized.',
        );
    }
}

export function clientScope(auth) {
    if (
        auth?.actorType !== 'client' ||
        !auth.actorId
    ) {
        throw new AuthorizationError(
            'Client authentication required.',
        );
    }

    return auth.actorId;
}

export async function resolveClient(publicId, executor) {
    const client = await queryOne(
        `SELECT
            id,
            public_id AS publicId,
            first_name AS firstName,
            last_name AS lastName,
            email,
            phone,
            company_name AS companyName
         FROM clients
         WHERE public_id = ?
           AND archived_at IS NULL
           AND status IN ('active', 'pending')
         FOR UPDATE`,
        [publicId],
        executor,
    );

    if (!client) {
        throw new NotFoundError('Client not found.');
    }

    return client;
}

export async function paginate({
    select,
    count,
    parameters = [],
    page,
    limit,
}) {
    const rows = await queryRows(
        `${select} LIMIT ? OFFSET ?`,
        [
            ...parameters,
            limit,
            (page - 1) * limit,
        ],
    );

    const result = await queryOne(
        count,
        parameters,
    );

    const total = Number(result?.total ?? 0);

    return {
        items: rows,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

export async function auditFinance({
    auth,
    resource,
    publicId,
    action = 'create',
    executor,
}) {
    await recordAuditEvent({
        auth,
        action,
        resourceType: resource,
        resourceId: publicId,
        outcome: 'success',
        severity: 'info',
    }, executor);
}