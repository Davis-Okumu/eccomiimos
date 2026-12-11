import { z } from 'zod';

import {
    assertConsentPurpose,
} from './consent.policy.js';

import {
    assertNotificationType,
} from '../../modules/notifications/notification.policy.js';

const channelSchema = z.enum([
    'email',
    'sms',
]);

const purposeSchema = z.enum([
    'marketing',
    'reminder',
]).refine((value) => {
    try {
        assertConsentPurpose(value);
        return true;
    } catch {
        return false;
    }
}, {
    message: 'Unsupported consent purpose.',
});

const decisionSchema = z.enum([
    'opted_in',
    'opted_out',
]);

const emptySchema = z.object({}).strict();

const consentInputSchema = z.object({
    channel: channelSchema,
    purpose: purposeSchema,
    decision: decisionSchema,
}).strict();

const withdrawalSchema = z.object({
    channel: channelSchema,
    purpose: purposeSchema,
}).strict();

const notificationTypeSchema = z.string()
    .min(1)
    .max(100)
    .refine((value) => {
        try {
            assertNotificationType(value);
            return true;
        } catch {
            return false;
        }
    }, {
        message: 'Unsupported notification type.',
    });

export const accountConsentInspectionValidation =
    Object.freeze({
        query: consentInputSchema,
    });

export const accountConsentMutationValidation =
    Object.freeze({
        query: emptySchema,
        body: consentInputSchema,
    });

export const accountConsentWithdrawalValidation =
    Object.freeze({
        query: emptySchema,
        body: withdrawalSchema,
    });

export const accountPreferenceListValidation =
    Object.freeze({
        query: emptySchema,
    });

export const accountInAppPreferenceValidation =
    Object.freeze({
        query: emptySchema,
        body: z.object({
            notificationType: notificationTypeSchema,
            channel: z.literal('in_app'),
            enabled: z.boolean(),
        }).strict(),
    });
