import { config } from '../../config/env.js';

import {
    ValidationError,
    AccountUnavailableError,
} from '../../errors/index.js';

export const AUTH_POLICY = Object.freeze({
    maximumFailedAttempts: 5,
    accountLockSeconds: 900,
    passwordHistoryLength: 5,
});

export function getAuthPolicy(actorType) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid identity interface.');
    }

    return config.auth[actorType];
}

export function assertPasswordPolicy(password) {
    if (
        typeof password !== 'string' ||
        password.length < config.password.minLength ||
        password.length > config.password.maxLength ||
        Buffer.byteLength(password, 'utf8') > 1024
    ) {
        throw new ValidationError([
            {
                field: 'password',
                code: 'INVALID_PASSWORD_LENGTH',
            },
        ]);
    }

    return password;
}

export function assertAccountAvailable(account) {
    if (
        !account ||
        account.status !== 'active' ||
        account.archived_at !== null
    ) {
        throw new AccountUnavailableError();
    }
}