import { z } from 'zod';

import {
    uuid,
} from '../invoices/finance.shared.js';

export const uploadDocumentSchema = z.object({
    title: z.string().trim().min(1).max(255),

    description: z.string()
        .trim()
        .max(5000)
        .optional(),

    documentType: z.enum([
        'agreement',
        'invoice',
        'receipt',
        'property_document',
        'project_document',
        'quotation',
        'other',
    ]),

    clientPublicId: uuid.optional(),
}).strict();

export const grantDocumentSchema = z.object({
    clientPublicId: uuid,

    canDownload: z.boolean().default(true),

    expiresAt: z.iso.datetime({
        offset: true,
    }).nullable().optional(),
}).strict();

export const revokeDocumentSchema = z.object({
    clientPublicId: uuid,
}).strict();