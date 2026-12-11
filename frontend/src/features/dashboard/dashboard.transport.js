import { apiClient } from '../../api/api.client.js';

import {
    createApiTransport,
} from '../../api/api.transport.js';

import {
    isIntegrationEnabled,
} from '../../config/integration.config.js';

import {
    createDashboardReader,
} from './dashboard.contract.mjs';

const transport = createApiTransport(apiClient);

export const dashboardEnabled = () =>
    isIntegrationEnabled('liveAuthentication') &&
    isIntegrationEnabled('liveCustomerResources');

export const dashboardActorType = 'client';
export const dashboardRoot = '/account';

export const readDashboard = createDashboardReader({
    actorType: dashboardActorType,
    enabled: dashboardEnabled,

    request: (path, signal) =>
        transport.request({
            feature: 'liveCustomerResources',
            path,
            method: 'GET',
            signal,
        }),
});