import {
    z,
    uuid,
    slug,
    text,
    optionalText,
    money,
    currency,
    pageSchema,
} from '../construction/construction.shared.js';

export const categorySchema = z.object({
    name: text(150),
    slug,
    description: optionalText(),
    sortOrder: z.number().int().min(0).max(100000).default(0),
}).strict();

export const serviceSchema = z.object({
    categoryPublicId: uuid,
    coverMediaPublicId: uuid.nullable().optional(),
    name: text(200),
    slug,
    summary: optionalText(2000),
    description: optionalText(50000),
    startingPrice: money.nullable().optional(),
    currency: currency.default('KES'),
    pricingType: z.enum([
        'fixed',
        'starting_from',
        'quotation',
    ]),
    estimatedDurationDays: z.number()
        .int().positive().max(36500).nullable().optional(),
    isFeatured: z.boolean().default(false),
    seoTitle: optionalText(255),
    seoDescription: optionalText(500),
}).strict().refine(
    input => input.pricingType === 'quotation' ||
        input.startingPrice != null,
    { path: ['startingPrice'] },
);

export const serviceListSchema = pageSchema.extend({
    category: slug.optional(),
    featured: z.enum(['true', 'false']).optional(),
    search: text(100).optional(),
}).strict();

export const publishSchema = z.object({
    published: z.boolean(),
}).strict();
