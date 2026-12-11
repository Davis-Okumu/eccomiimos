import {
    z,
    uuid,
    text,
    optionalText,
    money,
    currency,
    pageSchema,
} from './construction.shared.js';

export const requestSchema = z.object({
    servicePublicId: uuid,
    contactName: text(200),
    contactEmail: z.string().trim()
        .email().max(254).optional(),
    contactPhone: z.string().trim()
        .regex(/^\+?[0-9 ()-]{7,32}$/).optional(),
    projectTitle: text(255),
    requirements: text(10000),
    budgetMin: money.optional(),
    budgetMax: money.optional(),
    currency: currency.default('KES'),
    siteAddress: optionalText(500),
    preferredStartDate: z.iso.date().optional(),
}).strict()
    .refine(
        input => input.contactEmail || input.contactPhone,
        { path: ['contactEmail'] },
    )
    .refine(
        input => input.budgetMin === undefined ||
            input.budgetMax === undefined ||
            Number(input.budgetMin) <= Number(input.budgetMax),
        { path: ['budgetMax'] },
    );

export const requestStatuses = [
    'pending',
    'contacted',
    'under_review',
    'quoted',
    'accepted',
    'declined',
    'cancelled',
    'completed',
];

export const requestStatusSchema = z.object({
    status: z.enum(requestStatuses),
}).strict();

export const requestListSchema = pageSchema.extend({
    status: z.enum(requestStatuses).optional(),
}).strict();
