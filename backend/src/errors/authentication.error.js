import { AppError } from './app.error.js';

export class AuthenticationError extends AppError {
    constructor(options = {}) {
        super('Authentication is required.', {
            code: 'AUTHENTICATION_REQUIRED',
            statusCode: 401,
            expose: true,
            cause: options.cause,
        });
    }
}

export class InvalidCredentialsError extends AppError {
    constructor(options = {}) {
        super('Invalid authentication credentials.', {
            code: 'INVALID_CREDENTIALS',
            statusCode: 401,
            expose: true,
            cause: options.cause,
        });
    }
}

export class SessionExpiredError extends AppError {
    constructor(options = {}) {
        super('Your session has expired.', {
            code: 'SESSION_EXPIRED',
            statusCode: 401,
            expose: true,
            cause: options.cause,
        });
    }
}

export class InvalidTokenError extends AppError {
    constructor(options = {}) {
        super('The supplied token is invalid or expired.', {
            code: 'INVALID_TOKEN',
            statusCode: 401,
            expose: true,
            cause: options.cause,
        });
    }
}
