import {
    acquireDatabaseConnection,
} from './pool.js';

import {
    mapDatabaseError,
} from '../errors/error.mapper.js';

import {
    DatabaseTransactionError,
} from '../errors/database.error.js';

import {
    createComponentLogger,
    logErrorEvent,
} from '../utils/logger.utils.js';

export const TRANSACTION_ISOLATION_LEVELS =
    Object.freeze({
        READ_COMMITTED: 'READ COMMITTED',
        REPEATABLE_READ: 'REPEATABLE READ',
        SERIALIZABLE: 'SERIALIZABLE',
    });

const allowedIsolationLevels = new Set(
    Object.values(TRANSACTION_ISOLATION_LEVELS),
);

const logger = createComponentLogger(
    'database.transaction',
);

function safeLogError(event, error) {
    try {
        logErrorEvent(logger, event, error);
    } catch {
        // Preserve the original transaction failure.
    }
}

function normalizeTransactionError(error) {
    if (
        typeof error?.code === 'string' &&
        /^(ER_|PROTOCOL_|ECONN|ETIMEDOUT)/.test(error.code)
    ) {
        return mapDatabaseError(error);
    }

    return error;
}

export async function withTransaction(
    operation,
    {
        isolationLevel = undefined,
    } = {},
) {
    if (typeof operation !== 'function') {
        throw new TypeError(
            'A transaction operation is required.',
        );
    }

    if (
        isolationLevel !== undefined &&
        !allowedIsolationLevels.has(isolationLevel)
    ) {
        throw new TypeError(
            'Unsupported transaction isolation level.',
        );
    }

    const connection =
        await acquireDatabaseConnection();

    let transactionStarted = false;
    let commitAttempted = false;
    let discardConnection = false;

    try {
        if (isolationLevel !== undefined) {
            await connection.query(
                `SET TRANSACTION ISOLATION LEVEL ${isolationLevel}`,
            );
        }

        await connection.beginTransaction();

        transactionStarted = true;

        const result = await operation(connection);

        commitAttempted = true;

        await connection.commit();

        transactionStarted = false;

        return result;
    } catch (error) {
        if (transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                discardConnection = true;

                safeLogError(
                    'database_transaction_rollback_failed',
                    rollbackError,
                );
            }
        } else {
            discardConnection = true;
        }

        if (commitAttempted) {
            discardConnection = true;

            safeLogError(
                'database_transaction_commit_outcome_uncertain',
                error,
            );

            throw new DatabaseTransactionError({
                cause: error,
            });
        }

        safeLogError(
            'database_transaction_failed',
            error,
        );

        throw normalizeTransactionError(error);
    } finally {
        if (discardConnection) {
            connection.destroy();
        } else {
            connection.release();
        }
    }
}
