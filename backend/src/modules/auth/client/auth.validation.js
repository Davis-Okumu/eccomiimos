import { z } from 'zod';

import { config } from '../../../config/env.js';

export {
    loginSchema,
    changePasswordSchema,
    sessionIdSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    verificationCodeSchema,
    mfaCodeSchema,
} from '../auth.validation.js';

export const registrationSchema = z.object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),

    email: z.string()
        .trim()
        .max(254)
        .email()
        .transform((value) => value.toLowerCase()),

    password: z.string()
        .min(config.password.minLength)
        .max(config.password.maxLength)
        .refine(
            (value) =>
                Buffer.byteLength(value, 'utf8') <= 1024,
        ),

    phone: z.string()
        .regex(/^\+[1-9]\d{7,14}$/)
        .optional(),

    clientType: z.enum([
        'individual',
        'company',
    ]).default('individual'),

    companyName: z.string()
        .trim()
        .min(1)
        .max(200)
        .optional(),

    termsAccepted: z.literal(true),
    privacyAccepted: z.literal(true),

    termsVersion: z.string().trim().min(1).max(50),
    privacyVersion: z.string().trim().min(1).max(50),

}).strict().superRefine((value, context) => {
    if (
        value.clientType === 'company' &&
        !value.companyName
    ) {
        context.addIssue({
            code: 'custom',
            path: ['companyName'],
            message: 'Company name is required.',
        });
    }
});