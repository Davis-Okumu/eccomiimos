import { z } from 'zod';

import { config } from '../../config/env.js';

const emailSchema = z.string()
    .trim()
    .max(254)
    .email()
    .transform((value) => value.toLowerCase());

const existingPasswordSchema = z.string()
    .min(1)
    .max(1024)
    .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 1024,
    );

const newPasswordSchema = z.string()
    .min(config.password.minLength)
    .max(config.password.maxLength)
    .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 1024,
    );

export const loginSchema = z.object({
    email: emailSchema,
    password: existingPasswordSchema,
}).strict();

export const changePasswordSchema = z.object({
    currentPassword: existingPasswordSchema,
    newPassword: newPasswordSchema,
}).strict().refine(
    (value) => value.currentPassword !== value.newPassword,
    {
        path: ['newPassword'],
        message: 'New password must be different.',
    },
);

export const sessionIdSchema = z.object({
    sessionId: z.string().uuid(),
}).strict();

export const forgotPasswordSchema = z.object({
    email: emailSchema,
}).strict();

export const resetPasswordSchema = z.object({
    token: z.string()
        .min(32)
        .max(256)
        .regex(/^[A-Za-z0-9_-]+$/),
    password: newPasswordSchema,
}).strict();

export const verificationCodeSchema = z.object({
    challengeId: z.string().uuid(),
    code: z.string().regex(/^\d{6}$/),
}).strict();

export const mfaCodeSchema = z.object({
    code: z.string().regex(/^\d{6}$/),
}).strict();