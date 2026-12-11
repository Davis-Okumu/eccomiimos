import { ZodError } from 'zod';

import {
    AppError,
    isAppError,
} from './app.error.js';

import {
    BadRequestError,
    ValidationError,
    validationErrorFromZod,
} from './validation.error.js';

import {
    DuplicateResourceError,
} from './conflict.error.js';

import {
    InvalidStateTransitionError,
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
} from './business.error.js';

import {
    DatabaseError,
    DatabaseUnavailableError,
    DatabaseTransactionError,
    ReferentialIntegrityError,
} from './database.error.js';

const DATABASE_CONNECTION_ERRORS = new Set([
    'PROTOCOL_CONNECTION_LOST',
    'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
    'ER_CON_COUNT_ERROR',
    'ER_SERVER_SHUTDOWN',
    'ER_TOO_MANY_USER_CONNECTIONS',
]);

const DATABASE_TRANSACTION_ERRORS = new Set([
    'ER_LOCK_DEADLOCK',
    'ER_LOCK_WAIT_TIMEOUT',
]);

const DATABASE_RELATION_ERRORS = new Set([
    'ER_ROW_IS_REFERENCED_2',
    'ER_NO_REFERENCED_ROW_2',
    'ER_ROW_IS_REFERENCED',
    'ER_NO_REFERENCED_ROW',
]);

export function mapDatabaseError(error) {
    if (isAppError(error)) {
        return error;
    }

    const code = error?.code;

    if (code === 'ER_DUP_ENTRY') {
        return new DuplicateResourceError({ cause: error });
    }

    if (DATABASE_RELATION_ERRORS.has(code)) {
        return new ReferentialIntegrityError({ cause: error });
    }

    if (DATABASE_TRANSACTION_ERRORS.has(code)) {
        return new DatabaseTransactionError({ cause: error });
    }

    if (
        DATABASE_CONNECTION_ERRORS.has(code) ||
        [
            'ECONNREFUSED',
            'ECONNRESET',
            'ETIMEDOUT',
            'ENOTFOUND',
        ].includes(code)
    ) {
        return new DatabaseUnavailableError({ cause: error });
    }

    return new DatabaseError({ cause: error });
}

export function mapMulterError(error) {
    if (error?.code === 'LIMIT_FILE_SIZE') {
        return new PayloadTooLargeError({ cause: error });
    }

    const supportedCodes = new Set([
        'LIMIT_PART_COUNT',
        'LIMIT_FILE_COUNT',
        'LIMIT_FIELD_KEY',
        'LIMIT_FIELD_VALUE',
        'LIMIT_FIELD_COUNT',
        'LIMIT_UNEXPECTED_FILE',
        'MISSING_FIELD_NAME',
    ]);

    if (supportedCodes.has(error?.code)) {
        return new ValidationError([
            {
                field: 'file',
                code: error.code,
            },
        ], { cause: error });
    }

    return new BadRequestError({ cause: error });
}

export function normalizeError(error) {
    if (isAppError(error)) {
        return error;
    }

    if (error instanceof ZodError) {
        return validationErrorFromZod(error);
    }

    if (error?.name === 'MulterError') {
        return mapMulterError(error);
    }

    if (error?.type === 'entity.parse.failed') {
        return new BadRequestError({ cause: error });
    }

    if (error?.type === 'entity.too.large') {
        return new PayloadTooLargeError({ cause: error });
    }

    if (
        error?.type === 'encoding.unsupported' ||
        error?.type === 'charset.unsupported'
    ) {
        return new UnsupportedMediaTypeError({ cause: error });
    }

    if (
        error?.type === 'request.aborted' ||
        error?.type === 'request.size.invalid'
    ) {
        return new BadRequestError({ cause: error });
    }

    if (error?.code === 'INVALID_STATE_TRANSITION') {
        return new InvalidStateTransitionError({
            cause: error,
        });
    }

    if (
        typeof error?.code === 'string' &&
        /^(ER_|PROTOCOL_)/.test(error.code)
    ) {
        return mapDatabaseError(error);
    }

    return new AppError('An unexpected application error occurred.', {
        code: 'INTERNAL_SERVER_ERROR',
        statusCode: 500,
        operational: false,
        expose: false,
        cause: error,
    });
}
