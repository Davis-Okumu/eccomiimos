import { z } from 'zod';

import {
    uuid,
    amountSchema,
    positiveAmountSchema,
    currencySchema,
    dateSchema,
    toScaled,
} from './finance.shared.js';

const itemSchema = z.object({
    description: z.string().trim().min(1).max(2000),

    quantity: positiveAmountSchema.refine(
        (value) => toScaled(value) <= 999999999999999999n,
    ),

    unitPrice: amountSchema,

    discountAmount: amountSchema.default('0'),

    taxRate: amountSchema.refine(
        (value) => toScaled(value) <= 1000000n,
    ).default('0'),
}).strict();

export const createInvoiceSchema = z.object({
    clientPublicId: uuid,

    invoiceType: z.enum([
        'construction',
        'property',
        'service',
        'general',
    ]),

    currency: currencySchema,

    dueDate: dateSchema.nullable().optional(),

    notes: z.string().trim().max(5000)
        .nullable().optional(),

    items: z.array(itemSchema).min(1).max(100),
}).strict();

export const issueInvoiceSchema = z.object({
    issueDate: dateSchema.optional(),
}).strict();