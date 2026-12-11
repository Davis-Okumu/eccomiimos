import {
    z,
    uuid,
    slug,
    text,
    optionalText,
    money,
    currency,
    percentage,
    visibility,
    pageSchema,
} from '../construction/construction.shared.js';

export const projectStatuses = [
    'draft',
    'planned',
    'in_progress',
    'on_hold',
    'completed',
    'cancelled',
];

export const projectSchema = z.object({
    name: text(255),
    slug,
    description: optionalText(50000),
    projectType: text(50),
    clientPublicId: uuid.nullable().optional(),
    servicePublicId: uuid.nullable().optional(),
    constructionRequestPublicId: uuid.nullable().optional(),
    approvedBudget: money.default('0'),
    currency: currency.default('KES'),
    plannedStartDate: z.iso.date().nullable().optional(),
    plannedEndDate: z.iso.date().nullable().optional(),
    siteAddress: optionalText(500),
    isFeatured: z.boolean().default(false),
}).strict().refine(
    input => !input.plannedStartDate ||
        !input.plannedEndDate ||
        input.plannedEndDate >= input.plannedStartDate,
    { path: ['plannedEndDate'] },
);

export const projectListSchema = pageSchema.extend({
    status: z.enum(projectStatuses).optional(),
    featured: z.enum(['true', 'false']).optional(),
}).strict();

export const projectStatusSchema = z.object({
    status: z.enum(projectStatuses),
}).strict();

export const publicationSchema = z.object({
    published: z.boolean(),
}).strict();

export const progressSchema = z.object({
    title: text(255),
    description: text(10000),
    progressPercent: percentage,
    visibility: visibility.default('private'),
}).strict();

export const gallerySchema = z.object({
    mediaPublicId: uuid,
    mediaRole: z.enum(['cover', 'gallery', 'progress']),
    caption: optionalText(1000),
    visibility: visibility.default('private'),
    sortOrder: z.number().int().min(0).max(100000).default(0),
}).strict();
