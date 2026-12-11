import {
    z,
    uuid,
    text,
    optionalText,
    contactFields,
    hasContact,
    interestSchema,
    prioritySchema,
    pageSchema,
} from '../enquiries/crm.shared.js';

export const leadStatusSchema = z.enum([
    'pending',
    'contacted',
    'qualified',
    'negotiating',
    'converted',
    'lost',
]);

export const createLeadSchema = z.object({
    ...contactFields,
    interestType: interestSchema,
    priority: prioritySchema.default('normal'),
}).strict().refine(hasContact, {
    message: 'Email or phone is required.',
    path: ['contactEmail'],
});

export const leadListSchema = pageSchema.extend({
    status: leadStatusSchema.optional(),
}).strict();

export const leadStatusInputSchema = z.object({
    status: leadStatusSchema,
    reason: optionalText(2000),
}).strict().refine(
    input => input.status !== 'lost' || Boolean(input.reason),
    { path: ['reason'], message: 'Reason is required.' },
);

export const leadAssignmentSchema = z.object({
    administratorPublicId: uuid.nullable(),
}).strict();

export const leadActivitySchema = z.object({
    activityType: z.enum([
        'call',
        'email',
        'meeting',
        'follow_up',
        'note',
    ]),
    subject: text(255),
    notes: optionalText(10000),
}).strict();