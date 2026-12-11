import { z } from 'zod';

import {
    assertNotificationType,
} from './notification.policy.js';

const publicIdSchema = z.string()
    .regex(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
    .refine(
        value =>
            value !== '00000000-0000-0000-0000-000000000000',
        'Invalid notification identifier.',
    );

const notificationTypeSchema = z.string()
    .min(1)
    .max(100)
    .refine(value => {
        try {
            assertNotificationType(value);
            return true;
        } catch {
            return false;
        }
    }, 'Invalid notification type.');

const limitSchema = z.string()
    .regex(/^[1-9][0-9]{0,2}$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(100));

const booleanQuerySchema = z.enum([
    'true',
    'false',
]).transform(value => value === 'true');

const emptySchema = z.object({}).strict();

export const listNotificationsValidation = Object.freeze({
    query: z.object({
        limit: limitSchema.optional(),
        beforePublicId: publicIdSchema.optional(),
        unreadOnly: booleanQuerySchema.optional(),
        notificationType: notificationTypeSchema.optional(),
    }).strict(),
});

export const notificationIdentifierValidation = Object.freeze({
    params: z.object({
        publicId: publicIdSchema,
    }).strict(),

    query: emptySchema,
});

export const notificationMutationValidation = Object.freeze({
    params: z.object({
        publicId: publicIdSchema,
    }).strict(),

    query: emptySchema,
    body: emptySchema.optional(),
});

export const emptyNotificationQueryValidation = Object.freeze({
    query: emptySchema,
});

export const emptyNotificationMutationValidation = Object.freeze({
    query: emptySchema,
    body: emptySchema.optional(),
});

/**
 * In-app preferences are separate from email/SMS
 * consent and external communication authorization.
 */
export const updateInAppNotificationPreferenceValidation =
    Object.freeze({
        query: z.object({}).strict(),

        body: z.object({
            notificationType: notificationTypeSchema,
            enabled: z.boolean(),
        }).strict(),
    });