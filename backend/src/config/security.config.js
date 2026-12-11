import { config, isProduction } from './env.js';

export const SAFE_METHODS = Object.freeze([
    'GET',
    'HEAD',
    'OPTIONS',
]);

export const API_INTERFACES = Object.freeze([
    'public',
    'admin',
    'client',
    'webhooks',
]);

export const SECURITY_HEADERS = Object.freeze({
    REQUEST_ID: 'X-Request-ID',
    CSRF_TOKEN: 'X-CSRF-Token',
    IDEMPOTENCY_KEY: 'Idempotency-Key',
    RETRY_AFTER: 'Retry-After',
});

export const ALLOWED_REQUEST_HEADERS = Object.freeze([
    'Accept',
    'Content-Type',
    'Authorization',
    'X-CSRF-Token',
    'Idempotency-Key',
    'If-Match',
    'If-None-Match',
]);

export const EXPOSED_RESPONSE_HEADERS = Object.freeze([
    'X-Request-ID',
    'Retry-After',
    'RateLimit',
    'RateLimit-Policy',
    'ETag',
    'Location',
    'Content-Disposition',
]);

export function getInterfaceOrigins(apiInterface) {
    switch (apiInterface) {
        case 'admin':
            return [config.frontend.adminUrl];

        case 'client':
            return [config.frontend.publicUrl];

        case 'webhooks':
            return [];

        default:
            return [...config.cors.origins];
    }
}

export function createHelmetOptions() {
    return {
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'none'"],
                baseUri: ["'none'"],
                frameAncestors: ["'none'"],
                formAction: ["'none'"],
            },
        },

        strictTransportSecurity: isProduction
            ? {
                maxAge: 31536000,
                includeSubDomains: false,
                preload: false,
            }
            : false,

        crossOriginResourcePolicy: {
            policy: 'same-origin',
        },

        referrerPolicy: {
            policy: 'no-referrer',
        },

        frameguard: {
            action: 'deny',
        },

        noSniff: true,
    };
}
