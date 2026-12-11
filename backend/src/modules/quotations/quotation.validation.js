import {
    z,
    uuid,
    text,
    optionalText,
    pageSchema,
} from '../enquiries/crm.shared.js';

const decimal = z.string().regex(
    /^\d{1,9}(?:\.\d{1,4})?$/
);

export const quotationStatusSchema = z.enum([
    'draft',
    'sent',
    'accepted',
    'rejected',
    'cancelled',
]);

export const quotationListSchema = pageSchema.extend({
    status: quotationStatusSchema.optional(),
}).strict();

export const quotationItemSchema = z.object({
    description: text(2000),

    unit: optionalText(50),

    quantity: decimal.refine(
        value => Number(value) > 0 &&
            Number(value) <= 100000,
    ),

    unitPrice: decimal,

    discountAmount: decimal.default('0'),

    taxRate: decimal.refine(
        value => Number(value) <= 100,
    ).default('0'),
}).strict();

export const createQuotationSchema = z.object({
    clientPublicId: uuid,

    title: text(255),

    currency: z.literal('KES').default('KES'),

    terms: optionalText(20000),

    notes: optionalText(5000),

    validUntil: z.string().datetime({
        offset: true,
    }),

    items: z.array(quotationItemSchema)
        .min(1)
        .max(100),
}).strict();

export const quotationStatusInputSchema = z.object({
    status: z.enum(['sent', 'cancelled']),
}).strict();

export const quotationResponseSchema = z.object({
    decision: z.enum(['accepted', 'rejected']),

    comments: optionalText(5000),

    revisionNumber: z.number().int().positive(),
}).strict();