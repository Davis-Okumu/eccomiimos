import apiClient from '../../api/api.client.js';

import {
    appConfig,
} from '../../config/app.config.js';

import {
    createResourceReader,
} from './resource.contract.mjs';

import {
    resourceCatalogue,
} from './resource.catalogue.js';

export const resourceActor = 'admin';

export const resourceRoot = '/';

export const resourcesEnabled = () =>
    appConfig.liveAuthentication === true &&
    appConfig.liveApiEnabled === true;

export const readResource = createResourceReader({
    actor: resourceActor,

    catalogue: resourceCatalogue,

    enabled: resourcesEnabled,

    async request({
        endpoint,
        params,
        signal,
    }) {
        const response = await apiClient.request({
            url: endpoint,
            method: 'GET',
            params,
            signal,
        });

        return response.data;
    },
});