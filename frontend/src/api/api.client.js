import axios from 'axios';

import { appConfig } from '../config/app.config.js';

export const apiClient = axios.create({
    baseURL: appConfig.apiBaseUrl,

    timeout: 20000,

    withCredentials: true,

    headers: {
        Accept: 'application/json',
    },
});

let csrfToken = null;

export function setCsrfToken(token) {
    csrfToken =
        typeof token === 'string' && token.length
            ? token
            : null;
}

export function clearCsrfToken() {
    csrfToken = null;
}

apiClient.interceptors.request.use(config => {
    const method = String(
        config.method || 'get',
    ).toUpperCase();

    const safeMethods = [
        'GET',
        'HEAD',
        'OPTIONS',
    ];

    if (
        csrfToken &&
        !safeMethods.includes(method)
    ) {
        config.headers.set(
            'X-CSRF-Token',
            csrfToken,
        );
    }

    return config;
});

export function getApiErrorMessage(
    error,
    fallback = 'Something went wrong. Please try again.',
) {
    if (error?.code === 'ERR_CANCELED') {
        return 'Request cancelled.';
    }

    if (!error?.response) {
        return 'Unable to connect to the server.';
    }

    const status = error.response.status;

    if (status === 401) {
        return 'Please sign in to continue.';
    }

    if (status === 403) {
        return 'You do not have permission to perform this action.';
    }

    if (status === 404) {
        return 'The requested resource was not found.';
    }

    if (status === 429) {
        return 'Too many requests. Please try again shortly.';
    }

    if (status >= 500) {
        return 'The service is temporarily unavailable.';
    }

    return fallback;
}
