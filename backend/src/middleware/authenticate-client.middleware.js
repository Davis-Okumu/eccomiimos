import {
    readSessionCookie,
} from '../utils/session-cookie.utils.js';

import {
    resolveSession,
    requireFullyAuthenticated,
} from '../modules/auth/session.service.js';

export async function authenticateClientSession(req, res, next) {
    try {
        req.auth = await resolveSession(
            'client',
            readSessionCookie(req, 'client'),
        );

        next();
    } catch (error) {
        next(error);
    }
}

export const authenticateClient = [
    authenticateClientSession,
    requireFullyAuthenticated,
];