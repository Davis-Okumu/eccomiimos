import {
    createNotificationApi,
} from './notification-api.contract.js';

import {
    isIntegrationEnabled,
} from '../../config/integration.config.js';

export function createCustomerNotificationTransport({
    transport,
    getAuthenticatedSession,
}) {
    if (
        typeof transport?.request !== 'function' ||
        typeof getAuthenticatedSession !== 'function'
    ) {
        throw new TypeError('Trusted customer transport required.');
    }

    return createNotificationApi({
        isAuthorized() {
            const session = getAuthenticatedSession();

            return (
                isIntegrationEnabled('liveAuthentication') &&
                isIntegrationEnabled('liveCustomerResources') &&
                session?.isAuthenticated === true &&
                session.actorType === 'client' &&
                session.previewActive !== true
            );
        },

        request(options) {
            return transport.request({
                ...options,
                feature: 'liveCustomerResources',
            });
        },
    });
}