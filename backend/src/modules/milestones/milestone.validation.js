import {
    z,
    uuid,
    text,
    optionalText,
    percentage,
} from '../construction/construction.shared.js';

export const milestoneSchema = z.object({
    projectPublicId: uuid,
    name: text(255),
    description: optionalText(10000),
    sequenceNumber: z.number().int().min(1).max(10000),
    weightPercent: percentage.default(0),
    startDate: z.iso.date().nullable().optional(),
    dueDate: z.iso.date().nullable().optional(),
}).strict().refine(
    input => !input.startDate ||
        !input.dueDate ||
        input.dueDate >= input.startDate,
    { path: ['dueDate'] },
);

export const milestoneProgressSchema = z.object({
    progressPercent: percentage,
}).strict();
