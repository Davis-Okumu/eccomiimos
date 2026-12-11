import { z } from 'zod';

import {
    uuid,
    positiveAmountSchema,
} from '../invoices/finance.shared.js';

export const manualMethodSchema = z.enum([
    'mpesa',
    'bank_transfer',
    'cash',
    'cheque',
    'card',
]);

export const recordPaymentSchema = z.object({
    invoicePublicId: uuid,

    methodCode: manualMethodSchema,

    amount: positiveAmountSchema,

    externalReference: z.string()
        .trim()
        .min(3)
        .max(200),

    paidAt: z.iso.datetime({
        offset: true,
    }).optional(),
}).strict();

export const paymentMethodStatusSchema = z.object({
    active: z.boolean(),
}).strict();