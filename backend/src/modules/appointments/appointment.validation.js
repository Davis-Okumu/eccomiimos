import {
    z,
    uuid,
    text,
    optionalText,
    contactFields,
    hasContact,
    pageSchema,
} from '../enquiries/crm.shared.js';

export const appointmentStatusSchema = z.enum([
    'pending',
    'confirmed',
    'completed',
    'cancelled',
    'no_show',
]);

export const appointmentListSchema = pageSchema.extend({
    status: appointmentStatusSchema.optional(),
}).strict();

export const createAppointmentSchema = z.object({
    ...contactFields,

    appointmentTypePublicId: uuid,

    startsAt: z.string().datetime({
        offset: true,
    }),

    meetingMode: z.enum([
        'in_person',
        'phone',
        'online',
    ]).default('in_person'),

    clientNotes: optionalText(5000),
}).strict().refine(hasContact, {
    path: ['contactEmail'],
    message: 'Email or phone is required.',
});

export const appointmentStatusInputSchema = z.object({
    status: appointmentStatusSchema,
    reason: optionalText(1000),
}).strict();

export const appointmentAssignmentSchema = z.object({
    administratorPublicId: uuid,
}).strict();

export const appointmentCancellationSchema = z.object({
    reason: text(1000),
}).strict();

export const appointmentTypeSchema = z.object({
    code: z.string()
        .trim()
        .min(2)
        .max(100)
        .regex(/^[a-z0-9_]+$/),

    name: text(150),

    durationMinutes: z.number()
        .int()
        .min(15)
        .max(480),
}).strict();