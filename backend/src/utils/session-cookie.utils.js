import { config } from '../config/env.js';

function getSessionConfiguration(actorType) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid session actor type.');
    }

    return config.auth[actorType];
}

export function getSessionCookieName(actorType) {
    return getSessionConfiguration(actorType).cookieName;
}

export function getSessionCookieOptions(actorType) {
    getSessionConfiguration(actorType);

    return {
        ...config.auth.cookie,
        httpOnly: true,
        path: `${config.app.apiPrefix}/${actorType}`,
    };
}

export function readSessionCookie(req, actorType) {
    const token = req.cookies?.[
        getSessionCookieName(actorType)
    ];

    return typeof token === 'string' &&
        /^[A-Za-z0-9_-]{32,256}$/.test(token)
        ? token
        : null;
}

export function setSessionCookie(res, actorType, token) {
    if (
        typeof token !== 'string' ||
        !/^[A-Za-z0-9_-]{32,256}$/.test(token)
    ) {
        throw new TypeError('Invalid session token.');
    }

    const session = getSessionConfiguration(actorType);

    res.cookie(
        session.cookieName,
        token,
        {
            ...getSessionCookieOptions(actorType),
            maxAge: session.ttlSeconds * 1000,
        },
    );
}

export function clearSessionCookie(res, actorType) {
    res.clearCookie(
        getSessionCookieName(actorType),
        getSessionCookieOptions(actorType),
    );
}
