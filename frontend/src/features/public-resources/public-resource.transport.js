import { apiClient } from '../../api/api.client.js';

import {
    createApiTransport,
} from '../../api/api.transport.js';

import {
    isIntegrationEnabled,
} from '../../config/integration.config.js';

import {
    createPublicReader,
} from './public-resource.contract.mjs';

const transport = createApiTransport(apiClient);

export const publicReadsEnabled = () =>
    isIntegrationEnabled('livePublicReads');

export const readPublicResource = createPublicReader({
    enabled: publicReadsEnabled,

    request: ({ path, params, signal }) =>
        transport.request({
            feature: 'livePublicReads',
            path,
            method: 'GET',
            params,
            signal,
        }),
});