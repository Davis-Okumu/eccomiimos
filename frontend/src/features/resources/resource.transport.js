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
    createResourceReader,
} from './resource.contract.mjs';

import {
    resourceCatalogue,
} from './resource.catalogue.js';

const transport = createApiTransport(apiClient);

export const resourceActor = 'client';

export const resourceRoot = '/account';

export const resourcesEnabled = () =>
    isIntegrationEnabled('liveAuthentication') &&
    isIntegrationEnabled('liveCustomerResources');

export const readResource = createResourceReader({
    actor: resourceActor,

    catalogue: resourceCatalogue,

    enabled: resourcesEnabled,

    request: ({
        endpoint,
        params,
        signal,
    }) => transport.request({
        feature: 'liveCustomerResources',
        path: endpoint,
        method: 'GET',
        params,
        signal,
    }),
});