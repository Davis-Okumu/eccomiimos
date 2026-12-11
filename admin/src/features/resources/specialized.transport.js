import apiClient from '../../api/api.client.js';

import {
    createSpecializedOperations,
} from './specialized.contract.mjs';

import {
    resourcesEnabled,
} from './resource.transport.js';

export function createOperations(getSession) {
    return createSpecializedOperations({
        actor: 'admin',
        enabled: resourcesEnabled,
        getSession,

        async request({
            path,
            method,
            params,
            data,
            signal,
        }) {
            const response = await apiClient.request({
                url: path,
                method,
                params,
                data,
                signal,
            });

            return response.data;
        },
    });
}