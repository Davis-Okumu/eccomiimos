const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,79}$/;

export class AppError extends Error {
    constructor(message, {
        code = 'INTERNAL_SERVER_ERROR',
        statusCode = 500,
        expose = false,
        operational = true,
        details = undefined,
        cause = undefined,
        retryAfter = undefined,
    } = {}) {
        if (
            typeof message !== 'string' ||
            message.trim().length === 0
        ) {
            throw new TypeError('Error message is required.');
        }

        if (
            typeof code !== 'string' ||
            !ERROR_CODE_PATTERN.test(code)
        ) {
            throw new TypeError('Invalid application error code.');
        }

        if (
            !Number.isInteger(statusCode) ||
            statusCode < 400 ||
            statusCode > 599
        ) {
            throw new RangeError('Invalid HTTP error status.');
        }

        super(
            message,
            cause === undefined ? undefined : { cause },
        );

        this.name = new.target.name;
        this.code = code;
        this.statusCode = statusCode;
        this.isOperational = operational === true;

        this.expose =
            expose === true &&
            statusCode >= 400 &&
            statusCode < 500;

        this.details = this.expose ? details : undefined;

        if (retryAfter !== undefined) {
            if (
                !Number.isSafeInteger(retryAfter) ||
                retryAfter < 1 ||
                retryAfter > 86400
            ) {
                throw new RangeError('Invalid retry interval.');
            }

            this.retryAfter = retryAfter;
        }

        Error.captureStackTrace?.(this, new.target);
    }
}

export function isAppError(value) {
    return value instanceof AppError;
}
