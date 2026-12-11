import { z } from 'zod';

import {
    normalizeCampaignDraft,
    normalizeCampaignPublicId,
    normalizeCampaignSchedule,
} from '../campaigns/campaign.policy.js';

import {
    normalizeNewsletterPublicId,
    normalizeNewsletterPagination,
} from '../newsletter/newsletter.policy.js';

const emptySchema = z.object({}).strict();

function policyValidation(schema, validator, message) {
    return schema.superRefine((value, context) => {
        try {
            validator(value);
        } catch {
            context.addIssue({
                code: 'custom',
                message,
            });
        }
    });
}

const publicIdSchema = z.string()
    .length(36)
    .regex(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u,
    )
    .refine(
        value =>
            value !== '00000000-0000-0000-0000-000000000000',
        'Invalid public identifier.',
    );

const campaignPublicIdSchema = policyValidation(
    publicIdSchema,
    normalizeCampaignPublicId,
    'Invalid campaign identifier.',
);

const newsletterPublicIdSchema = policyValidation(
    publicIdSchema,
    normalizeNewsletterPublicId,
    'Invalid subscriber identifier.',
);

const limitSchema = z.string()
    .regex(/^[1-9][0-9]{0,2}$/u)
    .transform(Number)
    .pipe(z.number().int().min(1).max(100))
    .optional();

const newsletterListSchema = policyValidation(
    z.object({
        limit: limitSchema,
        beforePublicId: newsletterPublicIdSchema.optional(),
        status: z.enum([
            'pending',
            'confirmed',
            'unsubscribed',
        ]).optional(),
    }).strict(),
    normalizeNewsletterPagination,
    'Invalid subscriber pagination.',
);

const campaignListSchema = z.object({
    limit: limitSchema,
    beforePublicId: campaignPublicIdSchema.optional(),
    status: z.enum([
        'draft',
        'scheduled',
        'processing',
        'completed',
        'cancelled',
    ]).optional(),
}).strict();

const campaignDraftSchema = policyValidation(
    z.object({
        name: z.string().trim().min(1).max(200),
        templatePublicId: publicIdSchema,
        audience: z.object({
            type: z.literal('confirmed_subscribers'),
        }).strict(),
    }).strict(),
    normalizeCampaignDraft,
    'Invalid campaign draft.',
);

const campaignScheduleSchema = z.object({
    scheduledAt: policyValidation(
        z.string()
            .length(24)
            .regex(
                /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u,
            ),
        normalizeCampaignSchedule,
        'Invalid campaign schedule.',
    ),
}).strict();

const campaignParamsSchema = z.object({
    publicId: campaignPublicIdSchema,
}).strict();

export const newsletterListValidation =
    Object.freeze({
        query: newsletterListSchema,
    });

export const newsletterInspectionValidation =
    Object.freeze({
        query: emptySchema,
        params: z.object({
            publicId: newsletterPublicIdSchema,
        }).strict(),
    });

export const newsletterStatisticsValidation =
    Object.freeze({
        query: emptySchema,
    });

export const campaignListValidation =
    Object.freeze({
        query: campaignListSchema,
    });

export const campaignCreateValidation =
    Object.freeze({
        query: emptySchema,
        body: campaignDraftSchema,
    });

export const campaignEditValidation =
    Object.freeze({
        query: emptySchema,
        params: campaignParamsSchema,
        body: campaignDraftSchema,
    });

export const campaignScheduleValidation =
    Object.freeze({
        query: emptySchema,
        params: campaignParamsSchema,
        body: campaignScheduleSchema,
    });

export const campaignCancelValidation =
    Object.freeze({
        query: emptySchema,
        params: campaignParamsSchema,
        body: emptySchema,
    });

export const campaignStatisticsValidation =
    Object.freeze({
        query: emptySchema,
        params: campaignParamsSchema,
    });
