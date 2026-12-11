import { z } from 'zod';

import {
    assertCommunicationPublicId,
    normalizeCommunicationRecipient,
} from '../communications.policy.js';

import {
    assertSuppressionScope,
} from './suppression.policy.js';

const empty = z.object({}).strict();

const publicId = z.string().refine((value) => {
    try {
        assertCommunicationPublicId(value);
        return true;
    } catch {
        return false;
    }
}, 'Invalid public identifier.');

const params = z.object({
    suppressionPublicId: publicId,
}).strict();

const reasonCode = z.string()
    .min(1)
    .max(80)
    .regex(/^[A-Z][A-Z0-9_]*$/);

const credentials = {
    currentPassword: z.string().min(1).max(1024),
    code: z.string().regex(/^[0-9]{6}$/),
};

const scope = z.string().refine((value) => {
    try {
        assertSuppressionScope(value);
        return true;
    } catch {
        return false;
    }
}, 'Invalid suppression scope.');

export const suppressionInspectionValidation = {
    params,
    query: empty,
};

export const suppressionHistoryValidation = {
    params,
    query: z.object({
        beforePublicId: publicId.optional(),

        limit: z.string()
            .regex(/^[1-9][0-9]{0,2}$/)
            .transform(Number)
            .refine((value) => value <= 100)
            .optional(),
    }).strict(),
};

export const suppressionAssertionValidation = {
    params: empty,
    query: empty,

    body: z.object({
        channel: z.enum(['email', 'sms']),
        recipient: z.string().min(1).max(320),
        scope,
        reasonCode,
        ...credentials,
    }).strict().superRefine((value, context) => {
        try {
            normalizeCommunicationRecipient(
                value.channel,
                value.recipient,
            );
        } catch {
            context.addIssue({
                code: 'custom',
                path: ['recipient'],
                message: 'Invalid recipient.',
            });
        }
    }),
};

export const suppressionReleaseValidation = {
    params,
    query: empty,

    body: z.object({
        reasonCode,
        ...credentials,
    }).strict(),
};