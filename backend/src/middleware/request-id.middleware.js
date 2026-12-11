import {
    randomUUID,
} from 'node:crypto';

export const REQUEST_ID_HEADER = 'X-Request-ID';

export function generateRequestId() {
    return randomUUID();
}

export function requestIdMiddleware(req, res, next) {
    const requestId = generateRequestId();

    // Never trust an arbitrary identifier supplied by a client.
    req.id = requestId;

    res.setHeader(
        REQUEST_ID_HEADER,
        requestId,
    );

    return next();
}
