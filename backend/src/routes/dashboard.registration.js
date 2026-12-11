import {
    createAdminDashboardRouter,
    createClientDashboardRouter,
} from '../modules/dashboard/dashboard.routes.js';

export function createDashboardInterfaceModules() {
    return {
        admin: [
            {
                name: 'dashboard',
                router: createAdminDashboardRouter(),
            },
        ],
        client: [
            {
                name: 'dashboard',
                router: createClientDashboardRouter(),
            },
        ],
        public: [],
        webhooks: [],
    };
}
