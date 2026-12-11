import mysql from 'mysql2/promise';

import {
    createDatabasePoolOptions,
    getDatabaseConfigurationSummary,
} from '../config/database.config.js';

import {
    createComponentLogger,
    logEvent,
    logErrorEvent,
} from '../utils/logger.utils.js';

import {
    DatabaseUnavailableError,
} from '../errors/database.error.js';

const logger = createComponentLogger('database');

export const DATABASE_POOL_STATE = Object.freeze({
    IDLE: 'idle',
    INITIALIZING: 'initializing',
    READY: 'ready',
    CLOSING: 'closing',
    CLOSED: 'closed',
    FAILED: 'failed',
});

let pool = null;
let initializationPromise = null;
let shutdownPromise = null;
let state = DATABASE_POOL_STATE.IDLE;

function safeLog(level, event, metadata = {}) {
    try {
        logEvent(logger, level, event, metadata);
    } catch {
        // Logging must not interfere with database lifecycle.
    }
}

function safeLogError(event, error) {
    try {
        logErrorEvent(logger, event, error);
    } catch {
        // Never replace a database failure with a logging failure.
    }
}

export function getDatabasePoolState() {
    return state;
}

export function isDatabasePoolReady() {
    return (
        state === DATABASE_POOL_STATE.READY &&
        pool !== null
    );
}

export function getDatabasePool() {
    if (!isDatabasePoolReady()) {
        throw new DatabaseUnavailableError();
    }

    return pool;
}

export async function initializeDatabasePool() {
    if (shutdownPromise) {
        await shutdownPromise;
    }

    if (isDatabasePoolReady()) {
        return pool;
    }

    if (initializationPromise) {
        return initializationPromise;
    }

    state = DATABASE_POOL_STATE.INITIALIZING;

    initializationPromise = Promise.resolve().then(
        async () => {
            let candidate = null;

            try {
                safeLog(
                    'info',
                    'database_initialization_started',
                    getDatabaseConfigurationSummary(),
                );

                candidate = mysql.createPool(
                    createDatabasePoolOptions(),
                );

                const connection =
                    await candidate.getConnection();

                try {
                    await connection.ping();
                } finally {
                    connection.release();
                }

                pool = candidate;
                state = DATABASE_POOL_STATE.READY;

                safeLog(
                    'info',
                    'database_pool_initialized',
                    getDatabaseConfigurationSummary(),
                );

                return pool;
            } catch (error) {
                if (candidate) {
                    try {
                        await candidate.end();
                    } catch (cleanupError) {
                        safeLogError(
                            'database_initialization_cleanup_failed',
                            cleanupError,
                        );
                    }
                }

                pool = null;
                state = DATABASE_POOL_STATE.FAILED;

                safeLogError(
                    'database_initialization_failed',
                    error,
                );

                throw new DatabaseUnavailableError({
                    cause: error,
                });
            } finally {
                initializationPromise = null;
            }
        },
    );

    return initializationPromise;
}

export async function acquireDatabaseConnection() {
    try {
        return await getDatabasePool().getConnection();
    } catch (error) {
        if (error instanceof DatabaseUnavailableError) {
            throw error;
        }

        throw new DatabaseUnavailableError({
            cause: error,
        });
    }
}

export async function closeDatabasePool() {
    if (shutdownPromise) {
        return shutdownPromise;
    }

    shutdownPromise = Promise.resolve().then(
        async () => {
            try {
                if (initializationPromise) {
                    try {
                        await initializationPromise;
                    } catch {
                        // Failed initialization already cleaned up.
                    }
                }

                state = DATABASE_POOL_STATE.CLOSING;

                const activePool = pool;
                pool = null;

                if (activePool) {
                    await activePool.end();
                }

                state = DATABASE_POOL_STATE.CLOSED;

                safeLog(
                    'info',
                    'database_pool_closed',
                );
            } catch (error) {
                state = DATABASE_POOL_STATE.FAILED;

                safeLogError(
                    'database_pool_shutdown_failed',
                    error,
                );

                throw new DatabaseUnavailableError({
                    cause: error,
                });
            } finally {
                shutdownPromise = null;
            }
        },
    );

    return shutdownPromise;
}
