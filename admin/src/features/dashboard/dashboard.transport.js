import apiClient from '../../api/api.client.js';
import { appConfig } from '../../config/app.config.js';

import {
    createDashboardReader,
} from './dashboard.contract.mjs';

export const dashboardEnabled = () =>
    appConfig.liveAuthentication === true &&
    appConfig.liveApiEnabled === true;

export const dashboardActorType = 'admin';
export const dashboardRoot = '/';

export const readDashboard = createDashboardReader({
    actorType: dashboardActorType,
    enabled: dashboardEnabled,

    async request(path, signal) {
        const response = await apiClient.request({
            url: path,
            method: 'GET',
            signal,
        });

        return response.data;
    },
});