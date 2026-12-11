import { domainToASCII } from 'node:url';
import { z } from 'zod';

const emailSchema = z.email();

export function normalizeEmail(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Email must be a string.');
    }

    const email = value.trim();

    const separator = email.lastIndexOf('@');

    if (separator <= 0) {
        throw new TypeError('Invalid email address.');
    }

    const localPart = email.slice(0, separator);

    const domain = domainToASCII(
        email.slice(separator + 1),
    ).toLowerCase();

    const normalized = `${localPart}@${domain}`;

    if (
        Buffer.byteLength(localPart, 'utf8') > 64 ||
        Buffer.byteLength(normalized, 'utf8') > 254 ||
        !emailSchema.safeParse(normalized).success
    ) {
        throw new TypeError('Invalid email address.');
    }

    return normalized;
}

export function isValidEmail(value) {
    try {
        normalizeEmail(value);
        return true;
    } catch {
        return false;
    }
}

export function maskEmail(value) {
    const email = normalizeEmail(value);

    const separator = email.lastIndexOf('@');
    const localPart = email.slice(0, separator);
    const domain = email.slice(separator + 1);

    return `${localPart[0]}***@${domain}`;
}
