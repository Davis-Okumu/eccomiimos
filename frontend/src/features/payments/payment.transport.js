import { apiClient } from '../../api/api.client.js';
import { createApiTransport } from '../../api/api.transport.js';
import {
    isIntegrationEnabled,
} from '../../config/integration.config.js';
import {
    authenticationAvailable,
} from '../auth/auth-preview.js';

import { createPaymentApi } from './payment.api.js';

const transport = createApiTransport(apiClient);

export function createCustomerPaymentTransport({
    getSession,
} = {}) {
    return createPaymentApi({
        async request(options) {
            if (
                !authenticationAvailable ||
                !isIntegrationEnabled('liveAuthentication') ||
                !isIntegrationEnabled('livePayments')
            ) {
                throw new Error('Customer payment integration is unavailable.');
            }

            const session =
                typeof getSession === 'function'
                    ? await getSession()
                    : null;

            if (
                session?.isAuthenticated !== true ||
                session?.previewActive === true ||
                session?.fullyAuthenticated !== true ||
                !session?.customer
            ) {
                throw new Error('Customer authentication required.');
            }

            return transport.request(options);
        },
    });
}