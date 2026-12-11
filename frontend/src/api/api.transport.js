import {
    isIntegrationEnabled,
} from '../config/integration.config.js';

import {
    ApplicationApiError,
    normalizeApiError,
} from './api.errors.js';

const supportedMethods = new Set([
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
]);

const readOnlyFeatures = new Set([
    'livePublicReads',
]);

const supportedFeatures = new Set([
    'livePublicReads',
    'livePublicSubmissions',
    'liveAuthentication',
    'liveCustomerResources',
    'livePayments',
    'liveDocumentDownloads',
]);

function validatePath(path) {
    if (
        typeof path !== 'string' ||
        !path.startsWith('/') ||
        path.startsWith('//') ||
        path.includes('\\') ||
        path.includes('?') ||
        path.includes('#') ||
        /[\u0000-\u0020\u007f]/.test(path) ||
        /%2e|%2f|%5c|%25/i.test(path) ||
        path.split('/').some(
            segment => segment === '.' || segment === '..',
        )
    ) {
        throw new ApplicationApiError(
            'Invalid API request path.',
            { code: 'INVALID_API_PATH' },
        );
    }
}

export function createApiTransport(client) {
    if (!client || typeof client.request !== 'function') {
        throw new TypeError('A configured API client is required.');
    }

    async function request({
        feature,
        path,
        method = 'GET',
        params,
        data,
        signal,
        responseType,
    }) {
        if (
            !supportedFeatures.has(feature) ||
            !isIntegrationEnabled(feature)
        ) {
            throw new ApplicationApiError(
                'This service is not connected yet.',
                { code: 'INTEGRATION_DISABLED' },
            );
        }

        validatePath(path);

        const normalizedMethod = String(method).toUpperCase();

        if (!supportedMethods.has(normalizedMethod)) {
            throw new ApplicationApiError(
                'Unsupported request method.',
                { code: 'INVALID_REQUEST_METHOD' },
            );
        }

        if (
            readOnlyFeatures.has(feature) &&
            normalizedMethod !== 'GET'
        ) {
            throw new ApplicationApiError(
                'This integration supports read-only requests.',
                { code: 'METHOD_NOT_ALLOWED' },
            );
        }

        try {
            const response = await client.request({
                url: path,
                method: normalizedMethod,
                params,
                data,
                signal,
                responseType,
            });

            return response.data;
        } catch (error) {
            throw normalizeApiError(error);
        }
    }

    return Object.freeze({ request });
}
