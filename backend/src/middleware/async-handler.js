export function asyncHandler(handler) {
    if (typeof handler !== 'function') {
        throw new TypeError('A request handler is required.');
    }

    return function wrappedHandler(req, res, next) {
        return Promise.resolve()
            .then(() => handler(req, res, next))
            .catch(next);
    };
}
