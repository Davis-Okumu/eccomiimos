import {
    BadRequestError,
} from '../errors/index.js';

export function readIdempotencyKey({
    required = true,
} = {}) {
    return function idempotencyMiddleware(req, res, next) {
        const key = req.get('Idempotency-Key');

        if (!key && !required) {
            req.idempotencyKey = null;
            return next();
        }

        if (
            typeof key !== 'string' ||
            !/^[A-Za-z0-9._:-]{16,128}$/.test(key)
        ) {
            return next(new BadRequestError());
        }

        req.idempotencyKey = key;

        return next();
    };
}

export const requireIdempotencyKey =
    readIdempotencyKey();
