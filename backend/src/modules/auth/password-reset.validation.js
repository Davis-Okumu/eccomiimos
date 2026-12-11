import { z } from 'zod';

import { config } from '../../config/env.js';

const recoveryEmailSchema = z
    .string()
    .trim()
    .max(254)
    .pipe(z.email())
    .transform(
        (value) => value.toLowerCase(),
    );

const resetTokenSchema = z
    .string()
    .length(43)
    .regex(/^[A-Za-z0-9_-]{43}$/);

const recoveredPasswordSchema = z
    .string()
    .min(config.password.minLength)
    .max(config.password.maxLength)
    .refine(
        (value) =>
            Buffer.byteLength(
                value,
                'utf8',
            ) <= 1024,
        {
            message:
                'Password exceeds the maximum supported size.',
        },
    );

export const requestPasswordResetSchema =
    z.object({
        email: recoveryEmailSchema,
    }).strict();

export const confirmPasswordResetSchema =
    z.object({
        token: resetTokenSchema,
        password: recoveredPasswordSchema,
    }).strict();
