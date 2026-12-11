import { AppError } from './app.error.js';

export class IntegrationError extends AppError {
    constructor(options = {}) {
        super('An external service request failed.', {
            code: 'INTEGRATION_ERROR',
            statusCode: 502,
            expose: false,
            cause: options.cause,
        });
    }
}

export class IntegrationUnavailableError extends AppError {
    constructor(options = {}) {
        super('An external service is temporarily unavailable.', {
            code: 'INTEGRATION_UNAVAILABLE',
            statusCode: 503,
            expose: false,
            cause: options.cause,
        });
    }
}

export class IntegrationTimeoutError extends AppError {
    constructor(options = {}) {
        super('An external service request timed out.', {
            code: 'INTEGRATION_TIMEOUT',
            statusCode: 504,
            expose: false,
            cause: options.cause,
        });
    }
}

export class ServiceUnavailableError extends AppError {
    constructor(options = {}) {
        super('The requested service is temporarily unavailable.', {
            code: 'SERVICE_UNAVAILABLE',
            statusCode: 503,
            expose: false,
            cause: options.cause,
            retryAfter: options.retryAfter,
        });
    }
}
