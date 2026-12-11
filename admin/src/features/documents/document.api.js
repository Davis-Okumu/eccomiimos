import apiClient from '../../api/api.client.js';

import {
    appConfig,
} from '../../config/app.config.js';

import {
    createDocumentApi,
} from './document-api.contract.js';

export function createAdminDocumentApi({
    getAuth,
} = {}) {
    if (typeof getAuth !== 'function') {
        throw new TypeError(
            'An administrator session resolver is required.',
        );
    }

    return createDocumentApi({
        role: 'admin',

        isAuthorized() {
            if (
                !appConfig.liveAuthentication ||
                !appConfig.liveApiEnabled
            ) {
                return false;
            }

            const auth = getAuth();

            return (
                auth?.isAuthenticated === true &&
                Boolean(auth.administrator) &&
                auth.previewActive !== true
            );
        },

        async request({
            path,
            method,
            params,
            data,
            responseType,
            signal,
        }) {
            const response = await apiClient.request({
                url: path,
                method,
                params,
                data,
                responseType,
                signal,
            });

            return response.data;
        },
    });
}
