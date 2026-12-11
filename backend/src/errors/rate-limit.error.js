import { AppError } from './app.error.js';

export class RateLimitError extends AppError {
    constructor(retryAfter = 60) {
        super('Too many requests. Please try again later.', {
            code: 'RATE_LIMIT_EXCEEDED',
            statusCode: 429,
            expose: true,
            retryAfter,
        });
    }
}
