import { AppError } from './app.error.js';

export class NotFoundError extends AppError {
    constructor(options = {}) {
        super('The requested resource was not found.', {
            code: 'NOT_FOUND',
            statusCode: 404,
            expose: true,
            cause: options.cause,
        });
    }
}

export class RouteNotFoundError extends AppError {
    constructor() {
        super('The requested API endpoint was not found.', {
            code: 'ROUTE_NOT_FOUND',
            statusCode: 404,
            expose: true,
        });
    }
}
