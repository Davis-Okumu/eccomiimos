import apiClient from '../../api/api.client.js';
import { appConfig } from '../../config/app.config.js';
import { createAdminPaymentApi } from './admin-payment.api.js';

export function createAdministratorPaymentTransport({
    getSession,
} = {}) {
    async function authorized() {
        if (
            !appConfig.liveApiEnabled ||
            !appConfig.liveAuthentication ||
            typeof getSession !== 'function'
        ) {
            return false;
        }

        const session = await getSession();

        return (
            session?.isAuthenticated === true &&
            session?.fullyAuthenticated === true &&
            session?.previewActive !== true &&
            Boolean(session?.administrator)
        );
    }

    return createAdminPaymentApi({
        authorized,

        async request({
            method,
            path,
            params,
            data,
            signal,
        }) {
            if (!(await authorized())) {
                throw new Error('Administrator authentication required.');
            }

            if (!/^\/admin\/(?:payments|invoices)(?:\/|$)/.test(path)) {
                throw new Error('Invalid administrator payment path.');
            }

            // Financial mutations remain explicitly disconnected.
            if (method !== 'GET') {
                throw new Error('Live financial mutations are unavailable.');
            }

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