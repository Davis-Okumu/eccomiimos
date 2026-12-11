import { Router } from 'express';

import {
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
    uuid,
    slug,
    text,
    optionalText,
    pageSchema,
    parse,
    invalid,
    required,
    adminGuard,
    publicId,
    audit,
    paginate,
    sendList,
    resolvePublicMedia,
} from '../construction/construction.shared.js';

export {
    Router,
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
    uuid,
    slug,
    text,
    optionalText,
    pageSchema,
    parse,
    invalid,
    required,
    adminGuard,
    publicId,
    audit,
    paginate,
    sendList,
    resolvePublicMedia,
};

export const contentBody = text(200000);

export const sortOrder = z.number()
    .int()
    .min(0)
    .max(100000);

export const publicationSchema = z.object({
    status: z.enum([
        'draft',
        'published',
        'archived',
    ]),
}).strict();

export const seoFields = {
    seo_title: optionalText(255),
    seo_description: optionalText(500),
};

export function partial(schema) {
    return schema.partial().refine(
        value => Object.keys(value).length > 0,
        { message: 'At least one field is required.' },
    );
}

export const categorySchema = z.object({
    name: text(150),
    slug,
}).strict();

export async function resolveCategory(
    table,
    categoryPublicId,
    connection,
) {
    if (!['blog_categories', 'faq_categories'].includes(table)) {
        throw new TypeError('Invalid category table.');
    }

    return required(await queryOne(
        `SELECT id
         FROM ${table}
         WHERE public_id = ?
           AND is_active = 1
         FOR UPDATE`,
        [categoryPublicId],
        connection,
    ));
}
