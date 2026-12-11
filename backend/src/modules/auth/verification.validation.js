import { z } from 'zod';

export const requestEmailVerificationSchema =
    z.object({}).strict();

export const resendEmailVerificationSchema =
    z.object({}).strict();

export const confirmEmailVerificationSchema =
    z.object({
        challengeId: z.uuid(),

        code: z.string()
            .regex(
                /^\d{6}$/,
                'Enter a valid six-digit verification code.',
            ),
    }).strict();
