import { AppError } from './app.error.js';

export class BusinessRuleError extends AppError {
    constructor(options = {}) {
        super('The operation violates an applicable business rule.', {
            code: 'BUSINESS_RULE_VIOLATION',
            statusCode: 422,
            expose: true,
            cause: options.cause,
        });
    }
}

export class InvalidStateTransitionError extends AppError {
    constructor(options = {}) {
        super('The requested status transition is not permitted.', {
            code: 'INVALID_STATE_TRANSITION',
            statusCode: 409,
            expose: true,
            cause: options.cause,
        });
    }
}

export class PayloadTooLargeError extends AppError {
    constructor(options = {}) {
        super('The supplied payload exceeds the allowed size.', {
            code: 'PAYLOAD_TOO_LARGE',
            statusCode: 413,
            expose: true,
            cause: options.cause,
        });
    }
}

export class UnsupportedMediaTypeError extends AppError {
    constructor(options = {}) {
        super('The supplied media type is not supported.', {
            code: 'UNSUPPORTED_MEDIA_TYPE',
            statusCode: 415,
            expose: true,
            cause: options.cause,
        });
    }
}
