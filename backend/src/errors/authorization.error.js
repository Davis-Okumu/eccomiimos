import { AppError } from './app.error.js';

export class AuthorizationError extends AppError {
    constructor(options = {}) {
        super('You do not have permission to perform this action.', {
            code: 'FORBIDDEN',
            statusCode: 403,
            expose: true,
            cause: options.cause,
        });
    }
}

export class CsrfError extends AppError {
    constructor(options = {}) {
        super('Request security verification failed.', {
            code: 'CSRF_VALIDATION_FAILED',
            statusCode: 403,
            expose: true,
            cause: options.cause,
        });
    }
}

export class AccountUnavailableError extends AppError {
    constructor(options = {}) {
        super('This account is currently unavailable.', {
            code: 'ACCOUNT_UNAVAILABLE',
            statusCode: 403,
            expose: true,
            cause: options.cause,
        });
    }
}
