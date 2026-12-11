import { z } from 'zod';

const currentPasswordSchema = z.string()
    .min(1)
    .max(1024)
    .refine(
        (value) =>
            Buffer.byteLength(value, 'utf8') <= 1024,
    );

const authenticatorCodeSchema = z.string()
    .regex(/^\d{6}$/);

const enrollmentChallengeSchema = z.string()
    .min(32)
    .max(4096)
    .regex(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);

export const beginEnrollmentSchema = z.object({
    currentPassword: currentPasswordSchema,
}).strict();

export const confirmEnrollmentSchema = z.object({
    currentPassword: currentPasswordSchema,
    challenge: enrollmentChallengeSchema,
    code: authenticatorCodeSchema,
}).strict();

export const beginMfaReplacementSchema = z.object({
    currentPassword: currentPasswordSchema,
    currentCode: authenticatorCodeSchema,
}).strict();

export const confirmMfaReplacementSchema = z.object({
    currentPassword: currentPasswordSchema,
    currentCode: authenticatorCodeSchema,
    replacementCode: authenticatorCodeSchema,
    challenge: enrollmentChallengeSchema,
}).strict();

export const disableMfaSchema = z.object({
    currentPassword: currentPasswordSchema,
    code: authenticatorCodeSchema,
}).strict();

export const regenerateRecoveryCodesSchema =
    disableMfaSchema;