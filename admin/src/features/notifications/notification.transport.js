import apiClient from '../../api/api.client.js';
import { appConfig } from '../../config/app.config.js';

import {
    createNotificationApi,
} from './notification-api.contract.js';

export function createAdminNotificationTransport({
    getAuthenticatedSession,
}) {
    if (typeof getAuthenticatedSession !== 'function') {
        throw new TypeError('Trusted administrator session required.');
    }

    return createNotificationApi({
        isAuthorized() {
            const session = getAuthenticatedSession();

            return (
                appConfig.liveApiEnabled === true &&
                appConfig.liveAuthentication === true &&
                session?.isAuthenticated === true &&
                Boolean(session.administrator) &&
                session.previewActive !== true
            );
        },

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