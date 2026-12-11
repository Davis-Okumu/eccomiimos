import { z } from 'zod';

export const revokeAllSessionsSchema = z
    .object({
        currentPassword: z
            .string()
            .min(1)
            .max(1024)
            .refine(
                (value) =>
                    Buffer.byteLength(value, 'utf8') <= 1024,
                'Invalid password length.',
            ),

        code: z
            .string()
            .regex(/^\d{6}$/)
            .optional(),
    })
    .strict();