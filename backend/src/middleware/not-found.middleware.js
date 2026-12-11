import {
    RouteNotFoundError,
} from '../errors/not-found.error.js';

export function notFoundMiddleware(req, res, next) {
    next(new RouteNotFoundError());
}
