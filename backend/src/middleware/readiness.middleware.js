import {
    isApplicationReady,
} from '../config/lifecycle.config.js';

import {
    ServiceUnavailableError,
} from '../errors/index.js';

export function requireApplicationReady(req, res, next) {
    if (!isApplicationReady()) {
        return next(new ServiceUnavailableError());
    }

    return next();
}
