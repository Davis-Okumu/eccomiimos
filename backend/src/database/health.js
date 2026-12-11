import {
    performance,
} from 'node:perf_hooks';

import {
    getDatabasePoolState,
    isDatabasePoolReady,
    acquireDatabaseConnection,
} from './pool.js';

export async function checkDatabaseHealth() {
    const startedAt = performance.now();

    if (!isDatabasePoolReady()) {
        return {
            healthy: false,
            state: getDatabasePoolState(),
            durationMs: 0,
            checkedAt: new Date().toISOString(),
        };
    }

    let connection = null;

    try {
        connection =
            await acquireDatabaseConnection();

        await connection.ping();

        return {
            healthy: true,
            state: getDatabasePoolState(),
            durationMs: Math.round(
                performance.now() - startedAt,
            ),
            checkedAt: new Date().toISOString(),
        };
    } catch {
        return {
            healthy: false,
            state: getDatabasePoolState(),
            durationMs: Math.round(
                performance.now() - startedAt,
            ),
            checkedAt: new Date().toISOString(),
        };
    } finally {
        connection?.release();
    }
}
