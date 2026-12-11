import { z } from 'zod';

import {
    normalizeNewsletterSubscription,
} from './newsletter.policy.js';

import {
    assertNewsletterRawToken,
} from './newsletter.token.service.js';

import {
    NEWSLETTER_LIMITS,
} from './newsletter.constants.js';

const subscriptionSchema = z.object({
    email: z.string()
        .min(1)
        .max(NEWSLETTER_LIMITS.maximumEmailLength),

    name: z.string()
        .max(NEWSLETTER_LIMITS.maximumNameLength)
        .nullable()
        .optional(),

    consent: z.literal(true),
}).strict();

export const newsletterSubscriptionBodySchema =
    subscriptionSchema.transform((value, context) => {
        try {
            return normalizeNewsletterSubscription(value);
        } catch {
            context.addIssue({
                code: 'custom',
                message: 'Invalid newsletter subscription.',
            });

            return z.NEVER;
        }
    });

export const newsletterTokenBodySchema = z.object({
    token: z.string()
        .length(43)
        .regex(/^[A-Za-z0-9_-]{43}$/u)
        .refine((value) => {
            try {
                assertNewsletterRawToken(value);
                return true;
            } catch {
                return false;
            }
        }, {
            message: 'Invalid newsletter token.',
        }),
}).strict();

export const newsletterEmptyQuerySchema =
    z.object({}).strict();

export const newsletterSubscribeValidation =
    Object.freeze({
        body: newsletterSubscriptionBodySchema,
        query: newsletterEmptyQuerySchema,
    });

export const newsletterTokenValidation =
    Object.freeze({
        body: newsletterTokenBodySchema,
        query: newsletterEmptyQuerySchema,
    });
