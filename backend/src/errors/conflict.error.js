import { AppError } from './app.error.js';

export class ConflictError extends AppError {
    constructor(options = {}) {
        super('The request conflicts with the current resource state.', {
            code: 'CONFLICT',
            statusCode: 409,
            expose: true,
            cause: options.cause,
        });
    }
}

export class DuplicateResourceError extends AppError {
    constructor(options = {}) {
        super('A conflicting resource already exists.', {
            code: 'DUPLICATE_RESOURCE',
            statusCode: 409,
            expose: true,
            cause: options.cause,
        });
    }
}

export class IdempotencyConflictError extends AppError {
    constructor(options = {}) {
        super('This idempotency key has already been used.', {
            code: 'IDEMPOTENCY_CONFLICT',
            statusCode: 409,
            expose: true,
            cause: options.cause,
        });
    }
}

export class ConcurrentModificationError extends AppError {
    constructor(options = {}) {
        super('The resource has changed. Refresh and try again.', {
            code: 'CONCURRENT_MODIFICATION',
            statusCode: 409,
            expose: true,
            cause: options.cause,
        });
    }
}
