import { z } from 'zod';

import {
    assertCommunicationPublicId,
} from '../communications.policy.js';

const empty = z.object({}).strict();

const publicId = z.string().refine((value) => {
    try {
        assertCommunicationPublicId(value);
        return true;
    } catch {
        return false;
    }
}, 'Invalid public identifier.');

const channel = z.enum([
    'email',
    'sms',
]).optional();

const pagination = {
    limit: z.string()
        .regex(/^[1-9][0-9]{0,2}$/u)
        .transform(Number)
        .pipe(z.number().int().min(1).max(100))
        .optional(),

    beforePublicId: publicId.optional(),
};

const params = z.object({
    publicId,
}).strict();

export const reportingTemplateListValidation =
    Object.freeze({
        query: z.object({
            ...pagination,
            channel,

            active: z.enum(['true', 'false'])
                .transform(value => value === 'true')
                .optional(),
        }).strict(),
    });

export const reportingTemplateInspectionValidation =
    Object.freeze({
        params,
        query: empty,
    });

export const reportingMessageListValidation =
    Object.freeze({
        query: z.object({
            ...pagination,
            channel,

            status: z.string()
                .regex(/^[a-z][a-z0-9_]{0,49}$/u)
                .optional(),
        }).strict(),
    });

export const reportingMessageInspectionValidation =
    Object.freeze({
        params,
        query: empty,
    });

export const reportingStatisticsValidation =
    Object.freeze({
        query: z.object({
            channel,
        }).strict(),
    });
