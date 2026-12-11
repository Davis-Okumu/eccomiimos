import {
    createHmac,
    randomBytes,
    timingSafeEqual,
} from 'node:crypto';

import { config } from '../config/env.js';

export function generateCsrfToken() {
    return randomBytes(32).toString('base64url');
}

export function hashCsrfToken(token) {
    if (
        typeof token !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(token)
    ) {
        throw new TypeError('Invalid CSRF token.');
    }

    return createHmac(
        'sha256',
        Buffer.from(config.security.csrfSecret, 'hex'),
    )
        .update(token)
        .digest('hex');
}

export function verifyCsrfToken(token, expectedHash) {
    if (
        typeof expectedHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(expectedHash)
    ) {
        return false;
    }

    try {
        return timingSafeEqual(
            Buffer.from(hashCsrfToken(token), 'hex'),
            Buffer.from(expectedHash, 'hex'),
        );
    } catch {
        return false;
    }
}
