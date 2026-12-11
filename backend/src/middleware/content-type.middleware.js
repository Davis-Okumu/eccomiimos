import {
    UnsupportedMediaTypeError,
} from '../errors/index.js';

export function requireContentType(...allowedTypes) {
    if (allowedTypes.length === 0) {
        throw new TypeError('Allowed content types are required.');
    }

    return function contentTypeMiddleware(req, res, next) {
        if (allowedTypes.some((type) => req.is(type))) {
            return next();
        }

        return next(new UnsupportedMediaTypeError());
    };
}

export const requireJson = requireContentType(
    'application/json',
    'application/*+json',
);

export const requireMultipart = requireContentType(
    'multipart/form-data',
);
