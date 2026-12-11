import {
    API_INTERFACES,
} from '../config/security.config.js';

export function requestContextMiddleware(req, res, next) {
    req.context = {
        requestId: req.id,
        startedAt: new Date().toISOString(),
        interface: null,
    };

    next();
}

export function identifyInterface(apiInterface) {
    if (!API_INTERFACES.includes(apiInterface)) {
        throw new TypeError('Unknown API interface.');
    }

    return function interfaceMiddleware(req, res, next) {
        req.context.interface = apiInterface;
        next();
    };
}
