import { apiClient } from '../../api/api.client.js';
import { createApiTransport } from '../../api/api.transport.js';

import {
    createSpecializedOperations,
} from './specialized.contract.mjs';

import {
    resourcesEnabled,
} from './resource.transport.js';

const transport = createApiTransport(apiClient);

export function createOperations(getSession) {
    return createSpecializedOperations({
        actor: 'client',
        enabled: resourcesEnabled,
        getSession,

        request: options => transport.request({
            ...options,
            feature: 'liveCustomerResources',
        }),
    });
}