import axios from 'axios';
import { appConfig } from '../config/app.config.js';

let csrfToken = null;

export function setCsrfToken(value) {
    csrfToken =
        typeof value === 'string' && value.length
            ? value
            : null;
}

export function clearCsrfToken() {
    csrfToken = null;
}

const apiClient = axios.create({
    baseURL: appConfig.apiBaseUrl,
    timeout: 20000,
    withCredentials: true,
    headers: {
        Accept: 'application/json',
    },
});

apiClient.interceptors.request.use(config => {
    if (!appConfig.liveApiEnabled) {
        throw new Error(
            'Administration API integration is not enabled.',
        );
    }

    const method = String(
        config.method || 'get',
    ).toUpperCase();

    if (
        !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
        csrfToken
    ) {
        config.headers.set('X-CSRF-Token', csrfToken);
    }

    return config;
});

export function getApiErrorMessage(error) {
    const status = error?.response?.status;

    const messages = {
        400: 'Please review the submitted information.',
        401: 'Your session has expired. Please sign in.',
        403: 'You do not have permission for this action.',
        404: 'The requested record could not be found.',
        409: 'This record has changed. Please refresh.',
        422: 'Please correct the highlighted information.',
        429: 'Too many requests. Please try again later.',
    };

    if (messages[status]) {
        return messages[status];
    }

    if (status >= 500) {
        return 'The service is temporarily unavailable.';
    }

    return 'The request could not be completed.';
}

export default apiClient;
