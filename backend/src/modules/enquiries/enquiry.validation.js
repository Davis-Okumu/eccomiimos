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
} from './crm.shared.js';

export const enquiryStatusSchema = z.enum([
    'pending',
    'in_progress',
    'resolved',
    'closed',
]);

export const createEnquirySchema = z.object({
    ...contactFields,

    enquiryType: interestSchema.default('general'),

    subject: text(255),

    message: text(10000),
}).strict().refine(hasContact, {
    message: 'Email or phone is required.',
    path: ['contactEmail'],
});

export const enquiryListSchema = pageSchema.extend({
    status: enquiryStatusSchema.optional(),
}).strict();

export const enquiryStatusInputSchema = z.object({
    status: enquiryStatusSchema,
    reason: optionalText(1000),
}).strict();

export const enquiryAssignmentSchema = z.object({
    administratorPublicId: uuid.nullable(),
    priority: prioritySchema.optional(),
}).strict();

export const adminMessageSchema = z.object({
    body: text(10000),
    isInternal: z.boolean().default(false),
}).strict();

export const clientMessageSchema = z.object({
    body: text(10000),
}).strict();