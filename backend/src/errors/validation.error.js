import { AppError } from './app.error.js';

const FIELD_PATTERN = /^[A-Za-z0-9_.-]{1,160}$/;

export class ValidationError extends AppError {
    constructor(issues = [], options = {}) {
        const details = Array.isArray(issues)
            ? issues.slice(0, 100).map((issue) => {
                const field =
                    typeof issue?.field === 'string' &&
                    FIELD_PATTERN.test(issue.field)
                        ? issue.field
                        : 'request';

                const code =
                    typeof issue?.code === 'string' &&
                    /^[A-Z0-9_]{1,80}$/.test(issue.code)
                        ? issue.code
                        : 'INVALID_VALUE';

                return { field, code };
            })
            : [];

        super('Request validation failed.', {
            code: 'VALIDATION_ERROR',
            statusCode: 422,
            expose: true,
            details,
            cause: options.cause,
        });
    }
}

export class BadRequestError extends AppError {
    constructor(options = {}) {
        super('The request is invalid.', {
            code: 'BAD_REQUEST',
            statusCode: 400,
            expose: true,
            cause: options.cause,
        });
    }
}

export function validationErrorFromZod(error) {
    const issues = Array.isArray(error?.issues)
        ? error.issues
        : [];

    return new ValidationError(
        issues.map((issue) => ({
            field: Array.isArray(issue.path)
                ? issue.path
                    .filter((part) =>
                        typeof part === 'string' ||
                        typeof part === 'number',
                    )
                    .join('.') || 'request'
                : 'request',

            code: typeof issue.code === 'string'
                ? issue.code.toUpperCase()
                : 'INVALID_VALUE',
        })),
        { cause: error },
    );
}
