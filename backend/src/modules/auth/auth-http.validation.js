import { z } from 'zod';

export const emptyAuthenticationBodySchema =
    z.object({}).strict();

export const mfaChallengeSchema = z.object({
    code: z.string()
        .regex(/^\d{6}$/)
        .optional(),

    recoveryCode: z.string()
        .min(1)
        .max(128)
        .optional(),
}).strict().refine(
    (value) =>
        Number(value.code !== undefined) +
        Number(value.recoveryCode !== undefined) === 1,
    {
        message:
            'Provide exactly one authentication code.',
    },
);