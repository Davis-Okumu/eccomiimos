import { Router } from 'express';

import {
    isApplicationReady,
} from '../config/lifecycle.config.js';

import {
    checkDatabaseHealth,
} from '../database/index.js';

import {
    preventCaching,
} from '../middleware/security.middleware.js';

import {
    sendSuccess,
} from '../utils/response.utils.js';

const router = Router();

const HEALTH_TIMEOUT_MS = 2000;

let activeDatabaseProbe = null;

function getDatabaseProbe() {
    if (!activeDatabaseProbe) {
        activeDatabaseProbe = Promise.resolve()
            .then(() => checkDatabaseHealth())
            .catch(() => ({ healthy: false }))
            .finally(() => {
                activeDatabaseProbe = null;
            });
    }

    return activeDatabaseProbe;
}

async function checkReadiness() {
    if (!isApplicationReady()) {
        return false;
    }

    let timeout;

    try {
        const result = await Promise.race([
            getDatabaseProbe(),

            new Promise((resolve) => {
                timeout = setTimeout(
                    () => resolve({ healthy: false }),
                    HEALTH_TIMEOUT_MS,
                );
            }),
        ]);

        return result.healthy === true &&
            isApplicationReady();
    } finally {
        clearTimeout(timeout);
    }
}

router.use(preventCaching);

router.get('/live', (req, res) => {
    return sendSuccess(res, {
        status: 'alive',
    });
});

router.get('/ready', async (req, res) => {
    const ready = await checkReadiness();

    if (!ready) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'SERVICE_UNAVAILABLE',
                message: 'Service is not ready.',
            },
            timestamp: new Date().toISOString(),
            requestId: req.id,
        });
    }

    return sendSuccess(res, {
        status: 'ready',
    });
});

export default router;
