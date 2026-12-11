import { AppError } from './app.error.js';

export class DatabaseError extends AppError {
    constructor(options = {}) {
        super('A database operation failed.', {
            code: 'DATABASE_ERROR',
            statusCode: 500,
            expose: false,
            operational: false,
            cause: options.cause,
        });
    }
}

export class DatabaseUnavailableError extends AppError {
    constructor(options = {}) {
        super('The database is temporarily unavailable.', {
            code: 'DATABASE_UNAVAILABLE',
            statusCode: 503,
            expose: false,
            cause: options.cause,
        });
    }
}

export class DatabaseTransactionError extends AppError {
    constructor(options = {}) {
        super('The database transaction could not be completed.', {
            code: 'DATABASE_TRANSACTION_FAILED',
            statusCode: 503,
            expose: false,
            cause: options.cause,
        });
    }
}

export class ReferentialIntegrityError extends AppError {
    constructor(options = {}) {
        super('The operation conflicts with related records.', {
            code: 'REFERENTIAL_INTEGRITY_CONFLICT',
            statusCode: 409,
            expose: true,
            cause: options.cause,
        });
    }
}
