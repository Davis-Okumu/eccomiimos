import {
    apiClient,
} from '../../api/api.client.js';

import {
    createApiTransport,
} from '../../api/api.transport.js';

import {
    isIntegrationEnabled,
} from '../../config/integration.config.js';

import {
    createDocumentApi,
} from './document-api.contract.js';

export function createCustomerDocumentApi({
    getSession,
} = {}) {
    if (typeof getSession !== 'function') {
        throw new TypeError(
            'A genuine customer session resolver is required.',
        );
    }

    const transport = createApiTransport(apiClient);

    return createDocumentApi({
        role: 'client',

        isAuthorized() {
            if (
                !isIntegrationEnabled('liveAuthentication') ||
                !isIntegrationEnabled('liveCustomerResources')
            ) {
                return false;
            }

            const session = getSession();

            return (
                session?.isAuthenticated === true &&
                session?.actorType === 'client' &&
                session?.previewActive !== true
            );
        },

        request(options) {
            if (options.method !== 'GET') {
                throw new Error(
                    'Customer document writes are unavailable.',
                );
            }

            return transport.request({
                ...options,

                feature: options.responseType === 'blob'
                    ? 'liveDocumentDownloads'
                    : 'liveCustomerResources',
            });
        },
    });
}
