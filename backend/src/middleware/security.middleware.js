import helmet from 'helmet';

import {
    createHelmetOptions,
} from '../config/security.config.js';

export const securityMiddleware = helmet(
    createHelmetOptions(),
);

export function preventCaching(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    next();
}

export function permissionsPolicyMiddleware(req, res, next) {
    res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=(), payment=()',
    );

    next();
}
