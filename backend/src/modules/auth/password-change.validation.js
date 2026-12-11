import { z } from 'zod';

import { config } from '../../config/env.js';

const currentPasswordSchema = z
    .string()
    .min(1)
    .max(1024)
    .refine(
        (value) =>
            Buffer.byteLength(value, 'utf8') <= 1024,
        'Invalid password length.',
    );

const newPasswordSchema = z
    .string()
    .min(config.password.minLength)
    .max(config.password.maxLength)
    .refine(
        (value) =>
            Buffer.byteLength(value, 'utf8') <= 1024,
        'Invalid password length.',
    );

export const passwordChangeSchema = z
    .object({
        currentPassword: currentPasswordSchema,
        newPassword: newPasswordSchema,
        code: z
            .string()
            .regex(/^\d{6}$/)
            .optional(),
    })
    .strict()
    .refine(
        (data) =>
            data.currentPassword !== data.newPassword,
        {
            path: ['newPassword'],
            message:
                'Choose a different password.',
        },
    );
