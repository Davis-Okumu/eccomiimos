import { Router } from 'express';

import {
    adminGuard,
    clientGuard,
    requirePermission,
    sendSuccess,
} from '../construction/construction.shared.js';

import {
    getAdministratorDashboard,
    getClientDashboard,
} from './dashboard.service.js';

function preventCaching(req, res, next) {
    res.set('Cache-Control', 'private, no-store');
    next();
}

export function createAdminDashboardRouter() {
    const router = Router();

    adminGuard(router);

    router.get(
        '/',
        requirePermission('dashboard', 'read'),
        preventCaching,
        async (req, res) => {
            return sendSuccess(
                res,
                await getAdministratorDashboard(
                    req.auth,
                ),
            );
        },
    );

    return router;
}

export function createClientDashboardRouter() {
    const router = Router();

    clientGuard(router);

    router.get(
        '/',
        preventCaching,
        async (req, res) => {
            return sendSuccess(
                res,
                await getClientDashboard(
                    req.auth,
                ),
            );
        },
    );

    return router;
}
