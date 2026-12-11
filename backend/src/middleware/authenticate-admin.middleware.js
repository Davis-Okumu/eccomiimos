import {
    readSessionCookie,
} from '../utils/session-cookie.utils.js';

import {
    resolveSession,
    requireFullyAuthenticated,
} from '../modules/auth/session.service.js';

export async function authenticateAdminSession(req, res, next) {
    try {
        req.auth = await resolveSession(
            'admin',
            readSessionCookie(req, 'admin'),
        );

        next();
    } catch (error) {
        next(error);
    }
}

export const authenticateAdmin = [
    authenticateAdminSession,
    requireFullyAuthenticated,
];