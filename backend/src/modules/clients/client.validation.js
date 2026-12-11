import { z } from 'zod';

export const directoryQuerySchema = z.object({
    search: z.string().trim().max(200).default(''),
    status: z.enum([
        'pending',
        'active',
        'inactive',
        'suspended',
    ]).optional(),
    page: z.coerce.number().int().min(1)
        .max(100000).default(1),
    limit: z.coerce.number().int().min(1)
        .max(100).default(20),
}).strict();

export const directoryParamsSchema = z.object({
    publicId: z.string().uuid(),
}).strict();

export const createClientSchema = z.object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254)
        .transform((value) => value.toLowerCase()),
    phone: z.string().trim().min(1).max(32)
        .nullable().optional(),
    clientType: z.enum([
        'individual',
        'company',
    ]).default('individual'),
    companyName: z.string().trim().min(1).max(200)
        .nullable().optional(),
}).strict().refine(
    (value) =>
        value.clientType !== 'company'
        || Boolean(value.companyName),
    {
        path: ['companyName'],
        message: 'Company name is required.',
    },
);
